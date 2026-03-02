import {
  Avatar,
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import SendIcon from '@mui/icons-material/Send';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { RBAC_PERMISSIONS } from '@app/utils';
import Lightbox from '../components/Lightbox';
import SendUserMessageDialog from '../components/SendUserMessageDialog';
import { useAuth } from '../auth/AuthProvider';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';
import { API_BASE } from '../shared/api';
import { type AdminUser } from '../shared/admin-users';

type TicketsResponse = {
  total?: number;
};

type DonationSummary = {
  totals?: {
    toman?: number;
    usd?: number;
  };
};

type UserStats = {
  tickets: number | null;
  donations: {
    toman: number;
    usd: number;
  } | null;
};

type InfoItemProps = {
  label: string;
  value: ReactNode;
  mono?: boolean;
};

function InfoItem({ label, value, mono }: InfoItemProps) {
  if (value === null || value === undefined || value === '') {
    value = '—';
  }
  if (typeof value === 'string' || typeof value === 'number') {
    return (
      <Stack spacing={0.5}>
        <Typography variant="caption" color="text.secondary">
          {label}
        </Typography>
        <Typography variant="body2" className={mono ? 'font-mono' : undefined}>
          {value}
        </Typography>
      </Stack>
    );
  }
  return (
    <Stack spacing={0.5}>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      {value}
    </Stack>
  );
}

function UserDetailPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const { hasPermission } = useAuth();
  const apiFetch = useAuthorizedFetch();
  const language = i18n.language?.startsWith('fa') ? 'fa' : 'en';
  const canManageTickets = hasPermission(RBAC_PERMISSIONS.TicketsManage);
  const canManageMessages = hasPermission(RBAC_PERMISSIONS.MessagesManage);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; caption?: string } | null>(null);
  const [messageDialogOpen, setMessageDialogOpen] = useState(false);
  const [messageInfo, setMessageInfo] = useState<string | null>(null);

  const formatDate = useCallback(
    (value?: string | Date | null) => {
      if (!value) return '';
      const date = value instanceof Date ? value : new Date(value);
      const locale = language === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US';
      try {
        return new Intl.DateTimeFormat(locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(date);
      } catch {
        return date.toLocaleString();
      }
    },
    [language]
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!id) return;
      const userId = Number(id);
      if (!Number.isFinite(userId)) {
        setError(t('users.details.invalidId'));
        return;
      }
      setError(null);
      try {
        const response = await apiFetch(`${API_BASE}/users/${userId}`);
        if (!response.ok) {
          const text = await response.text();
          throw new Error(text || `Status ${response.status}`);
        }
        const body = (await response.json()) as AdminUser | null;
        if (active) {
          setUser(body);
        }
      } catch (err) {
        if (active) setError((err as Error).message);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [apiFetch, id, t]);

  useEffect(() => {
    let active = true;
    const loadStats = async () => {
      if (!user) return;
      try {
        const [ticketsResp, donationsResp] = await Promise.all([
          apiFetch(
            `${API_BASE}/tickets/user/${user.telegramId}?includeClosed=true&skip=0&take=1`
          ),
          apiFetch(`${API_BASE}/donations/user/${user.telegramId}/summary`),
        ]);

        const nextStats: UserStats = {
          tickets: null,
          donations: null,
        };

        if (ticketsResp.ok) {
          const body = (await ticketsResp.json()) as TicketsResponse;
          nextStats.tickets = typeof body?.total === 'number' ? body.total : null;
        }

        if (donationsResp.ok) {
          const body = (await donationsResp.json()) as DonationSummary;
          nextStats.donations = {
            toman: typeof body?.totals?.toman === 'number' ? body.totals.toman : 0,
            usd: typeof body?.totals?.usd === 'number' ? body.totals.usd : 0,
          };
        }

        if (active) {
          setStats(nextStats);
        }
      } catch {
        if (active) {
          setStats({
            tickets: null,
            donations: null,
          });
        }
      }
    };
    void loadStats();
    return () => {
      active = false;
    };
  }, [apiFetch, user]);

  const title = useMemo(() => {
    if (!user) return t('users.details.title');
    return user.displayName || user.username || `User ${user.telegramId}`;
  }, [t, user]);

  const languageLabel = useMemo(() => {
    if (!user?.languageCode) return '—';
    const key = `languages.${user.languageCode}`;
    const translated = t(key);
    return translated !== key ? translated : user.languageCode.toUpperCase();
  }, [t, user?.languageCode]);

  const donationCurrencyLabel = useMemo(() => {
    if (!user?.donationCurrency) return '—';
    const key = `donations.currency.${user.donationCurrency}`;
    const translated = t(key);
    return translated !== key ? translated : user.donationCurrency.toUpperCase();
  }, [t, user?.donationCurrency]);

  const yesLabel = t('common.yes');
  const noLabel = t('common.no');
  const rulesAccepted = Boolean(user?.rulesAcceptedAt);
  const rulesAcceptedVersion =
    typeof user?.rulesAcceptedVersion === 'number' && user.rulesAcceptedVersion > 0
      ? user.rulesAcceptedVersion
      : undefined;
  const channelJoined = Boolean(user?.channelJoinedAt);

  const formatCount = (value: number | null | undefined) =>
    typeof value === 'number' ? value.toLocaleString() : '—';


  const statsItems = [
    {
      label: t('users.details.tickets'),
      value: formatCount(stats?.tickets),
    },
    {
      label: t('users.details.donations'),
      value: stats?.donations
        ? `${t('donations.currency.toman')}: ${formatCount(stats.donations.toman)}`
        : '—',
      hint: stats?.donations
        ? `${t('donations.currency.usd')}: ${formatCount(stats.donations.usd)}`
        : undefined,
    },
  ];

  if (error) {
    return (
      <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
        <Typography color="error">{error}</Typography>
      </Paper>
    );
  }

  if (!user) {
    return (
      <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
        <Typography>{t('common.loading')}</Typography>
      </Paper>
    );
  }

  return (
    <Stack spacing={2} sx={{ flex: 1, minHeight: 0 }}>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        alignItems={{ xs: 'flex-start', md: 'center' }}
        justifyContent="space-between"
        spacing={2}
      >
        <Stack direction="row" spacing={2} alignItems="center">
          <Avatar
            sx={{ width: 56, height: 56, fontSize: 18, cursor: user.photoUrl ? 'pointer' : 'default' }}
            src={user.photoUrl ?? undefined}
            onClick={() =>
              user.photoUrl
                ? setLightbox({ src: user.photoUrl, caption: user.displayName ?? user.username ?? undefined })
                : undefined
            }
          >
            {(user.displayName || user.username || 'U').slice(0, 2).toUpperCase()}
          </Avatar>
          <Stack spacing={0.5}>
            <Typography variant="h5" className="font-semibold">
              {title}
            </Typography>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="body2" color="text.secondary">
                {user.username ? `@${user.username}` : '—'}
              </Typography>
              <Chip
                size="small"
                label={t(`users.types.${user.userType ?? 'regular'}`)}
                color={user.userType === 'admin' ? 'error' : 'default'}
              />
            </Stack>
          </Stack>
        </Stack>
        <Stack direction="row" spacing={1}>
          {canManageMessages ? (
            <Button
              variant="contained"
              startIcon={<SendIcon />}
              onClick={() => {
                setMessageInfo(null);
                setMessageDialogOpen(true);
              }}
            >
              {t('users.actions.message')}
            </Button>
          ) : null}
          {canManageTickets ? (
            <Button
              variant="outlined"
              component={Link}
              to={`/tickets?userId=${user.id}`}
            >
              {t('users.actions.tickets')}
            </Button>
          ) : null}
          {canManageMessages ? (
            <Button
              variant="outlined"
              component={Link}
              to={`/messages?userId=${user.id}`}
            >
              {t('nav.messages')}
            </Button>
          ) : null}
        </Stack>
      </Stack>
      {messageInfo ? <Alert severity="success">{messageInfo}</Alert> : null}

      <Paper className="panel" elevation={0} sx={{ p: 3, borderRadius: 2 }}>
        <Stack spacing={2}>
          <Typography variant="subtitle1" className="font-semibold">
            {t('users.details.profile')}
          </Typography>
          <Divider />
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
            }}
          >
            <InfoItem label={t('users.columns.id')} value={user.id} mono />
            <InfoItem label={t('users.details.telegramId')} value={user.telegramId} mono />
            <InfoItem label={t('users.columns.name')} value={user.displayName || '—'} />
            <InfoItem label={t('users.details.firstName')} value={user.firstName} />
            <InfoItem label={t('users.details.lastName')} value={user.lastName} />
            <InfoItem
              label={t('users.columns.username')}
              value={user.username ? `@${user.username}` : '—'}
              mono
            />
            <InfoItem label={t('users.columns.language')} value={languageLabel} />
            <InfoItem
              label={t('users.columns.roles')}
              value={
                user.roles?.length ? (
                  <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                    {user.roles.map((role) => (
                      <Chip
                        key={role.id}
                        label={role.name}
                        size="small"
                        color={role.key === 'admin' ? 'error' : 'default'}
                      />
                    ))}
                  </Stack>
                ) : (
                  '—'
                )
              }
            />
            <InfoItem
              label={t('users.columns.authUsername')}
              value={user.authUsername || '—'}
              mono
            />
            <InfoItem label={t('users.details.donationCurrency')} value={donationCurrencyLabel} />
            <InfoItem
              label={t('users.columns.createdAt')}
              value={formatDate(user.createdAt) || '—'}
            />
            <InfoItem
              label={t('users.columns.lastSeen')}
              value={formatDate(user.lastSeen) || '—'}
            />
            <InfoItem
              label={t('users.details.rulesAccepted')}
              value={rulesAccepted ? yesLabel : noLabel}
            />
            <InfoItem
              label={t('users.details.rulesAcceptedVersion')}
              value={rulesAcceptedVersion}
              mono
            />
            <InfoItem
              label={t('users.details.rulesAcceptedAt')}
              value={formatDate(user.rulesAcceptedAt)}
            />
            <InfoItem
              label={t('users.details.channelJoined')}
              value={channelJoined ? yesLabel : noLabel}
            />
            <InfoItem
              label={t('users.details.channelJoinedAt')}
              value={formatDate(user.channelJoinedAt)}
            />
          </Box>
        </Stack>
      </Paper>

      <Paper className="panel" elevation={0} sx={{ p: 3, borderRadius: 2 }}>
        <Stack spacing={2}>
          <Typography variant="subtitle1" className="font-semibold">
            {t('users.details.stats')}
          </Typography>
          <Divider />
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' },
            }}
          >
            {statsItems.map((item) => (
              <Paper key={item.label} variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">
                  {item.label}
                </Typography>
                <Typography variant="h6">{item.value}</Typography>
                {item.hint ? (
                  <Typography variant="caption" color="text.secondary">
                    {item.hint}
                  </Typography>
                ) : null}
              </Paper>
            ))}
          </Box>
        </Stack>
      </Paper>

      <Lightbox
        open={Boolean(lightbox)}
        src={lightbox?.src}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />
      <SendUserMessageDialog
        open={messageDialogOpen}
        user={
          user
            ? {
                id: user.id,
                telegramId: user.telegramId,
                username: user.username,
                displayName: user.displayName,
              }
            : null
        }
        onClose={() => setMessageDialogOpen(false)}
        onSent={(message) => setMessageInfo(message)}
      />
    </Stack>
  );
}

export default UserDetailPage;
