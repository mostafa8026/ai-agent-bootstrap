import { Avatar, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';

export type UserIdentity = {
  id?: number | null;
  telegramId?: number | null;
  username?: string | null;
  displayName?: string | null;
  photoUrl?: string | null;
};

export type UserIdentityCellProps = {
  user?: UserIdentity | null;
  fallbackLabel?: string;
  avatarSize?: number;
  secondaryExtra?: ReactNode;
  onAvatarClick?: (user: UserIdentity) => void;
};

const normalizeUsername = (value?: string | null) => {
  const trimmed = value?.trim();
  if (!trimmed) return '';
  return trimmed.replace(/^@+/, '');
};

function UserIdentityCell({
  user,
  fallbackLabel = '—',
  avatarSize = 32,
  secondaryExtra,
  onAvatarClick,
}: UserIdentityCellProps) {
  const username = normalizeUsername(user?.username);
  const displayName = user?.displayName?.trim() ?? '';
  const primaryLabel =
    displayName ||
    (username ? `@${username}` : '') ||
    (typeof user?.telegramId === 'number' ? `ID ${user.telegramId}` : fallbackLabel);
  const secondaryParts = [username ? `@${username}` : '—'];
  if (typeof user?.id === 'number') {
    secondaryParts.push(`#${user.id}`);
  }
  const secondaryLabel = secondaryParts.join(' · ');
  const avatarSeed = displayName || username || primaryLabel || 'U';
  const avatarText = avatarSeed.slice(0, 1).toUpperCase();
  const canPreviewPhoto = Boolean(user?.photoUrl && onAvatarClick);

  return (
    <Stack direction="row" spacing={1} alignItems="center" className="w-full h-full">
      <Avatar
        sx={{ width: avatarSize, height: avatarSize, cursor: canPreviewPhoto ? 'pointer' : 'default' }}
        src={user?.photoUrl ?? undefined}
        onClick={(event) => {
          if (!canPreviewPhoto || !user) return;
          event.stopPropagation();
          onAvatarClick?.(user);
        }}
      >
        {avatarText}
      </Avatar>
      <Stack spacing={0} className="min-w-0">
        <Typography className="font-medium text-left" noWrap title={primaryLabel}>
          {primaryLabel}
        </Typography>
        <Stack direction="row" spacing={0.75} alignItems="center" className="min-w-0">
          <Typography variant="caption" color="text.secondary" noWrap title={secondaryLabel}>
            {secondaryLabel}
          </Typography>
          {secondaryExtra}
        </Stack>
      </Stack>
    </Stack>
  );
}

export default UserIdentityCell;
