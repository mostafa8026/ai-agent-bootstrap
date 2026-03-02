const logFlow = (title, expectation) =>
  console.log(`[Settings Flow] ${title} — ${expectation}`);
const logMetric = (label, value) =>
  console.log(`[Settings Flow] ${label}: ${value}`);

export async function runSettingsFlow({
  backendBase,
  joinUrl,
  fetchJson,
  authFetchJson,
  assert,
}) {
  const authed = authFetchJson ?? fetchJson;

  logFlow('Public settings', 'GET /settings/public should expose rules and channel settings');
  const publicSettings = await fetchJson(joinUrl(backendBase, '/settings/public'));
  assert(
    typeof publicSettings.rulesVersion === 'number',
    'Public settings missing rulesVersion',
  );
  assert(
    typeof publicSettings.channelJoinRequiredEnabled === 'boolean',
    'Public settings missing channelJoinRequiredEnabled',
  );
  logMetric('Rules version', publicSettings.rulesVersion);

  logFlow('Update settings', 'Enable channel join requirement');
  const updated = await authed(joinUrl(backendBase, '/settings'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      channelJoinRequiredEnabled: true,
    }),
  });
  assert(
    updated.channelJoinRequiredEnabled === true,
    'Settings channelJoinRequiredEnabled was not updated',
  );

  return {
    rulesVersion:
      typeof updated.rulesVersion === 'number'
        ? updated.rulesVersion
        : publicSettings.rulesVersion,
  };
}
