export const RBAC_PERMISSIONS = {
  AdminAll: 'admin.all',
  DashboardView: 'dashboard.view',
  UsersManage: 'users.manage',
  RolesManage: 'roles.manage',
  DonationsManage: 'donations.manage',
  TicketsManage: 'tickets.manage',
  MessagesManage: 'messages.manage',
  SettingsManage: 'settings.manage',
  ProxiesManage: 'proxies.manage',
  DevopsManage: 'devops.manage',
  TelegramBasic: 'telegram.basic',
} as const;

export type RbacPermission =
  (typeof RBAC_PERMISSIONS)[keyof typeof RBAC_PERMISSIONS];

export const DEFAULT_ROLE_KEYS = {
  Admin: 'admin',
  TelegramUser: 'telegram_user',
} as const;
