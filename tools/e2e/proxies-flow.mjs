const logFlow = (title, expectation) =>
  console.log(`[Proxies Flow] ${title} — ${expectation}`);
const logMetric = (label, value) =>
  console.log(`[Proxies Flow] ${label}: ${value}`);

export async function runProxiesFlow({
  backendBase,
  joinUrl,
  fetchJson,
  authFetchJson,
  assert,
  botServiceSecret,
}) {
  const authed = authFetchJson ?? fetchJson;

  logFlow('Create proxy', 'Admin can create proxy entries');
  const created = await authed(joinUrl(backendBase, '/proxies'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: `E2E Proxy ${Date.now()}`,
      url: 'socks5://127.0.0.1:9050',
      active: true,
    }),
  });
  assert(created.id, 'Proxy create did not return id');

  logFlow('List proxies', 'Admin list should include created proxy');
  const list = await authed(joinUrl(backendBase, '/proxies'));
  assert(Array.isArray(list), 'Proxy list response is not an array');
  assert(list.some((proxy) => proxy.id === created.id), 'Created proxy missing from list');

  logFlow('Pool (bot)', 'Bot pool should include active proxy');
  const pool = await fetchJson(joinUrl(backendBase, '/proxies/pool'), {
    headers: { 'x-bot-secret': botServiceSecret },
  });
  assert(Array.isArray(pool), 'Proxy pool response is not an array');
  assert(pool.some((entry) => entry.id === created.id), 'Active proxy missing from pool');
  logMetric('Pool size', pool.length);

  logFlow('Report success', 'Bot reports success');
  const successReport = await fetchJson(
    joinUrl(backendBase, `/proxies/${created.id}/report`),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bot-secret': botServiceSecret,
      },
      body: JSON.stringify({ ok: true }),
    },
  );
  assert(successReport.successCount >= 1, 'Proxy success count did not increment');

  logFlow('Report failure', 'Bot reports failure with reason');
  const failureReport = await fetchJson(
    joinUrl(backendBase, `/proxies/${created.id}/report`),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bot-secret': botServiceSecret,
      },
      body: JSON.stringify({ ok: false, error: 'timeout' }),
    },
  );
  assert(failureReport.failureCount >= 1, 'Proxy failure count did not increment');
  assert(
    failureReport.lastFailureReason === 'timeout',
    'Proxy failure reason did not persist',
  );

  logFlow('Update proxy', 'Admin can disable proxy');
  const updated = await authed(joinUrl(backendBase, `/proxies/${created.id}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ active: false }),
  });
  assert(updated.active === false, 'Proxy did not update to inactive');

  logFlow('Delete proxy', 'Admin can delete proxy');
  const removed = await authed(joinUrl(backendBase, `/proxies/${created.id}`), {
    method: 'DELETE',
  });
  assert(removed?.ok === true, 'Proxy delete did not return ok');
}
