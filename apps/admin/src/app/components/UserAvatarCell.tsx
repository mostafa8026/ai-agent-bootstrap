import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import { IconButton, Tooltip } from '@mui/material';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import UserIdentityCell, {
  type UserIdentity,
  type UserIdentityCellProps,
} from './UserIdentityCell';

export type UserAvatarCellProps = UserIdentityCellProps & {
  disableDetailLink?: boolean;
  detailLinkPath?: string;
};

function UserAvatarCell({
  user,
  secondaryExtra,
  disableDetailLink = false,
  detailLinkPath,
  ...props
}: UserAvatarCellProps) {
  const { t } = useTranslation();
  const userId = typeof user?.id === 'number' ? user.id : null;

  const detailLink = !disableDetailLink && userId ? (
    <Tooltip title={t('users.actions.details')}>
      <IconButton
        component={Link}
        to={detailLinkPath ?? `/users/${userId}`}
        size="small"
        aria-label={t('users.actions.details')}
        onClick={(event) => event.stopPropagation()}
        sx={{ p: 0.25, fontSize: 16 }}
      >
        <OpenInNewRounded fontSize="inherit" />
      </IconButton>
    </Tooltip>
  ) : null;

  const mergedSecondaryExtra: ReactNode = detailLink ? (
    <>
      {detailLink}
      {secondaryExtra}
    </>
  ) : (
    secondaryExtra
  );

  return (
    <UserIdentityCell
      {...props}
      user={user}
      secondaryExtra={mergedSecondaryExtra}
    />
  );
}

export type { UserIdentity, UserIdentityCellProps };
export default UserAvatarCell;
