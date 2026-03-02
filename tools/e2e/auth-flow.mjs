const logFlow = (title, expectation) =>
  console.log(`[Auth Flow] ${title} — ${expectation}`);
const logMetric = (label, value) =>
  console.log(`[Auth Flow] ${label}: ${value}`);

export async function runAuthFlow({
  backendBase,
  joinUrl,
  fetchJson,
  requestJson,
  withAuthHeaders,
  assert,
  adminUsername,
  adminPassword,
}) {
  logFlow('Unauthorized guard', 'GET /auth/me should reject missing token');
  const unauthMe = await requestJson(joinUrl(backendBase, '/auth/me'));
  assert(unauthMe.status === 401, 'Expected /auth/me to require Authorization header');

  logFlow('Invalid login', 'Wrong password should return 401');
  const invalid = await requestJson(joinUrl(backendBase, '/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminUsername, password: `${adminPassword}!wrong` }),
  });
  assert(invalid.status === 401, 'Invalid credentials did not return 401');

  logFlow('Valid login', 'Admin credentials should return token and user');
  const login = await fetchJson(joinUrl(backendBase, '/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminUsername, password: adminPassword }),
  });
  assert(login.token, 'Login did not return token');
  assert(login.refreshToken, 'Login did not return refresh token');
  assert(login.user?.id, 'Login did not return user profile');
  logMetric('Admin user id', login.user.id);

  const authOptions =
    typeof withAuthHeaders === 'function'
      ? (token) => withAuthHeaders({}, token)
      : (token) => ({
          headers: { Authorization: `Bearer ${token}` },
        });

  logFlow('Profile', 'GET /auth/me should return same user with token');
  const me = await fetchJson(joinUrl(backendBase, '/auth/me'), authOptions(login.token));
  assert(me.user?.id === login.user.id, '/auth/me did not return the logged-in user');

  logFlow('Refresh token', 'POST /auth/refresh should return a new access token');
  const refreshed = await fetchJson(joinUrl(backendBase, '/auth/refresh'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: login.refreshToken }),
  });
  assert(refreshed.token, 'Refresh did not return token');
  assert(refreshed.refreshToken, 'Refresh did not return refresh token');
  const refreshedProfile = await fetchJson(
    joinUrl(backendBase, '/auth/me'),
    authOptions(refreshed.token),
  );
  assert(
    refreshedProfile.user?.id === login.user.id,
    'Refresh token did not map to the same user',
  );

  return {
    token: refreshed.token ?? login.token,
    refreshToken: refreshed.refreshToken ?? login.refreshToken,
    user: refreshedProfile.user ?? me.user ?? login.user,
  };
}
