import { runSupportTicketFlows } from './support-flow.mjs';
import { runUsersFlow } from './users-flow.mjs';
import { runDonationsFlow } from './donations-flow.mjs';
import { runAuthFlow } from './auth-flow.mjs';
import { runRolesFlow } from './roles-flow.mjs';
import { runSettingsFlow } from './settings-flow.mjs';
import { runProxiesFlow } from './proxies-flow.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getEnv = (key, fallback) => process.env[key] ?? fallback;

const backendBase = getEnv('E2E_BACKEND_URL', 'http://localhost:3000/api');
const backendOrigin = backendBase.replace(/\/api\/?$/, '');
const backendUrl = new URL(backendBase);
const backendPort =
  backendUrl.port || (backendUrl.protocol === 'https:' ? '443' : '80');
const backendLoopback = `${backendUrl.protocol}//127.0.0.1:${backendPort}`;
const botHealthUrl = getEnv(
  'E2E_BOT_HEALTH_URL',
  'http://localhost:3001/api/bot/health',
);
const adminUsername = getEnv('E2E_ADMIN_USERNAME', 'bootstrap-admin');
const adminPassword = getEnv('E2E_ADMIN_PASSWORD', 'bootstrap-password');
const botServiceSecret = getEnv('BOT_SERVICE_SECRET', 'e2e-bot-secret');

const joinUrl = (base, path) =>
  `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
const toAbsolute = (url) =>
  url.startsWith('http') ? url : `${backendOrigin}/${url.replace(/^\//, '')}`;
const toBackendLoopback = (url) =>
  url.startsWith('http') ? url : `${backendLoopback}/${url.replace(/^\//, '')}`;

const assert = (condition, message) => {
  if (!condition) {
    throw new Error(message);
  }
};

const formatBody = (body) =>
  typeof body === 'string' ? body : JSON.stringify(body);

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const raw = await response.text();
  let body = raw;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = raw;
  }
  return { ok: response.ok, status: response.status, body };
}

async function fetchJson(url, options = {}) {
  const result = await requestJson(url, options);
  if (!result.ok) {
    throw new Error(
      `Request ${options.method || 'GET'} ${url} failed with status ${
        result.status
      }: ${formatBody(result.body)}`,
    );
  }
  return result.body;
}

async function waitForJson(url, { attempts = 30, delayMs = 2000 } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const { ok, body, status } = await requestJson(url);
      if (ok) return body;
      console.log(`Attempt ${attempt}: ${url} responded with ${status}`);
    } catch (error) {
      console.log(`Attempt ${attempt}: ${url} unreachable - ${error.message}`);
    }
    await sleep(delayMs);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const withAuthHeaders = (options = {}, token) => {
  if (!token) return options;
  return {
    ...options,
    headers: {
      ...(options.headers ?? {}),
      Authorization: `Bearer ${token}`,
    },
  };
};

async function verifyServiceHealth() {
  console.log('Waiting for backend health endpoint...');
  const backendHealth = await waitForJson(joinUrl(backendBase, '/health'));
  assert(
    ['ok', 'degraded', 'down'].includes(backendHealth.status),
    `Unexpected backend status: ${backendHealth.status}`,
  );
  assert(
    Array.isArray(backendHealth.dependencies),
    'Backend health payload missing dependencies',
  );

  console.log('Waiting for bot health endpoint...');
  const botHealth = await waitForJson(botHealthUrl);
  assert(
    ['ok', 'degraded', 'down'].includes(botHealth.status),
    `Unexpected bot status: ${botHealth.status}`,
  );
}

async function main() {
  await verifyServiceHealth();
  const authResult = await runAuthFlow({
    backendBase,
    joinUrl,
    fetchJson,
    requestJson,
    withAuthHeaders,
    assert,
    adminUsername,
    adminPassword,
  });
  const adminToken = authResult.token;
  const adminLogin = { user: authResult.user, token: authResult.token };
  const authedFetchJson = (url, options = {}) =>
    fetchJson(url, withAuthHeaders(options, adminToken));
  const authedRequestJson = (url, options = {}) =>
    requestJson(url, withAuthHeaders(options, adminToken));

  const settingsResult = await runSettingsFlow({
    backendBase,
    joinUrl,
    fetchJson,
    authFetchJson: authedFetchJson,
    assert,
  });

  const { primaryUser } = await runUsersFlow({
    backendBase,
    joinUrl,
    fetchJson,
    authFetchJson: authedFetchJson,
    assert,
    adminAuth: { username: adminUsername, password: adminPassword },
    adminUser: adminLogin.user,
    rulesVersion: settingsResult.rulesVersion,
  });

  const activeUser = primaryUser ?? adminLogin.user;

  await runRolesFlow({
    backendBase,
    joinUrl,
    fetchJson,
    requestJson,
    authFetchJson: authedFetchJson,
    withAuthHeaders,
    assert,
    adminToken,
  });

  await runDonationsFlow(
    {
      backendBase,
      joinUrl,
      fetchJson,
      requestJson,
      authFetchJson: authedFetchJson,
      assert,
    },
    activeUser,
  );

  await runProxiesFlow({
    backendBase,
    joinUrl,
    fetchJson,
    authFetchJson: authedFetchJson,
    assert,
    botServiceSecret,
  });

  await runSupportTicketFlows({
    backendBase,
    joinUrl,
    fetchJson,
    authFetchJson: authedFetchJson,
    requestJson: authedRequestJson,
    toAbsolute,
    toBackendLoopback,
    assert,
  });

  console.log('E2E checks completed successfully ✅');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
