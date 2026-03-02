export type AdminRole = {
  id: number;
  key: string;
  name: string;
  description?: string | null;
  permissions?: string[];
};

export type AdminUser = {
  id: number;
  telegramId: number;
  username?: string | null;
  displayName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  languageCode: string;
  createdAt: string;
  lastSeen: string;
  photoUrl?: string | null;
  donationCurrency?: string | null;
  rulesAcceptedAt?: string | null;
  rulesAcceptedVersion?: number | null;
  channelJoinedAt?: string | null;
  userType?: 'admin' | 'regular';
  authUsername?: string | null;
  roles?: AdminRole[];
  permissions?: string[];
};
