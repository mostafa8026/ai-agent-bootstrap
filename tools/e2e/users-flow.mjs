const logFlow = (title, expectation) =>
  console.log(`[Users Flow] ${title} — ${expectation}`);
const logMetric = (label, value) =>
  console.log(`[Users Flow] ${label}: ${value}`);

export async function runUsersFlow({
  backendBase,
  joinUrl,
  fetchJson,
  authFetchJson,
  assert,
  adminAuth,
  adminUser,
  rulesVersion,
}) {
  const telegramId = Math.floor(200000 + Math.random() * 700000);
  const secondaryTelegramId = telegramId + 1;
  const authUsername = `admin_${telegramId}`;
  const password = 'Adm1n!234';
  const authed = authFetchJson ?? fetchJson;

  logFlow('Start user', 'Create a base user with language EN');
  const user = await fetchJson(joinUrl(backendBase, '/users/start'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      telegramId,
      username: `user_${telegramId}`,
      firstName: 'E2E',
      lastName: 'User',
      languageCode: 'en',
      donationCurrency: 'toman',
    }),
  });
  assert(user.telegramId === telegramId, 'User start response mismatch');
  logMetric('Created user id', user.id);

  logFlow('Accept rules', 'User should be able to accept rules version');
  const accepted = await fetchJson(joinUrl(backendBase, '/users/rules/accept'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      telegramId,
      rulesVersion: typeof rulesVersion === 'number' ? rulesVersion : undefined,
    }),
  });
  assert(
    typeof accepted.rulesAcceptedVersion === 'number' &&
      accepted.rulesAcceptedVersion > 0,
    'Rules acceptance did not store version',
  );
  assert(accepted.rulesAcceptedAt, 'Rules acceptance missing timestamp');

  logFlow('Start second user', 'Seed another regular user for list realism');
  const user2 = await fetchJson(joinUrl(backendBase, '/users/start'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      telegramId: secondaryTelegramId,
      username: `user_${secondaryTelegramId}`,
      firstName: 'E2E',
      lastName: 'User2',
      languageCode: 'fa',
      donationCurrency: 'usd',
    }),
  });
  assert(user2.telegramId === secondaryTelegramId, 'Second user start mismatch');
  logMetric('Created second user id', user2.id);

  logFlow('Update user', 'Update user language through public endpoint');
  const updatedUser = await fetchJson(joinUrl(backendBase, '/users/update'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ telegramId, languageCode: 'fa' }),
  });
  assert(updatedUser.languageCode === 'fa', 'User language did not update');

  logFlow('Update currency', 'Switch donation currency to USD');
  const currencyUser = await fetchJson(joinUrl(backendBase, '/users/currency'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ telegramId, currency: 'usd' }),
  });
  assert(currencyUser.donationCurrency === 'usd', 'Donation currency did not update');

  logFlow('Admin profile', 'Verify bootstrap admin is available for protected routes');
  const adminProfile = await authed(joinUrl(backendBase, '/auth/me'));
  assert(adminProfile?.user?.id, 'Admin profile is not available');

  logFlow('Lookup by telegram', 'User detail should include donation currency');
  const lookup = await fetchJson(
    joinUrl(backendBase, `/users/by-telegram/${telegramId}`),
  );
  assert(lookup.donationCurrency === 'usd', 'Lookup did not reflect donation currency');

  logFlow('Users list', 'Listing users should include the created admin');
  const list = await authed(joinUrl(backendBase, '/users?take=10&skip=0'));
  assert(list.total >= 1, 'Users list is unexpectedly empty');
  logMetric('Users total', list.total);

  logFlow('Stats', 'Totals should be non-zero and include series');
  const stats = await authed(joinUrl(backendBase, '/users/stats'));
  assert(stats.total >= 1, 'User stats total should be at least 1');
  assert(Array.isArray(stats.series), 'User stats series missing');
  logMetric('Stats total', stats.total);
  logMetric('Stats todayCount', stats.todayCount);

  return {
    adminUser: adminUser ?? adminProfile.user,
    adminAuth: adminAuth ?? { username: authUsername, password },
    primaryUser: updatedUser ?? user,
    secondaryUser: user2,
  };
}
