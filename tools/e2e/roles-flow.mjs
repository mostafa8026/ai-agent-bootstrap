const logFlow = (title, expectation) =>
  console.log(`[Roles Flow] ${title} — ${expectation}`);
const logMetric = (label, value) =>
  console.log(`[Roles Flow] ${label}: ${value}`);

export async function runRolesFlow({
  backendBase,
  joinUrl,
  fetchJson,
  requestJson,
  authFetchJson,
  withAuthHeaders,
  assert,
  adminToken,
}) {
  const authed =
    authFetchJson ??
    ((url, options = {}) => fetchJson(url, withAuthHeaders(options, adminToken)));

  logFlow('Unauthorized list', 'GET /roles should require auth');
  const unauthList = await requestJson(joinUrl(backendBase, '/roles'));
  assert(unauthList.status === 401, 'Expected /roles to require Authorization');

  logFlow('List roles', 'Auth should return default roles');
  const roles = await authed(joinUrl(backendBase, '/roles'));
  assert(Array.isArray(roles) && roles.length >= 1, 'Roles list is empty');
  logMetric('Existing roles', roles.length);

  const key = `e2e-role-${Date.now()}`;
  logFlow('Create role', 'Create a custom role with limited permissions');
  const created = await authed(joinUrl(backendBase, '/roles'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      key,
      name: 'E2E Role',
      description: 'E2E role for auth flow',
      permissions: ['dashboard.view'],
    }),
  });
  assert(created?.id, 'Role creation failed');
  assert(created.permissions?.includes('dashboard.view'), 'Role permissions not set');

  logFlow('Update role', 'Rename and change permissions');
  const updated = await authed(joinUrl(backendBase, `/roles/${created.id}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'E2E Role Updated',
      permissions: ['roles.manage', 'users.manage'],
    }),
  });
  assert(updated.name === 'E2E Role Updated', 'Role name did not update');
  assert(
    updated.permissions?.includes('roles.manage') &&
      updated.permissions?.includes('users.manage'),
    'Updated permissions not applied',
  );

  logFlow('Delete role', 'Remove the custom role');
  const removed = await authed(joinUrl(backendBase, `/roles/${created.id}`), {
    method: 'DELETE',
  });
  assert(removed?.success !== false, 'Role delete did not succeed');

  const afterDelete = await authed(joinUrl(backendBase, '/roles'));
  assert(
    !afterDelete.some((role) => role.id === created.id || role.key === key),
    'Deleted role still present',
  );
}
