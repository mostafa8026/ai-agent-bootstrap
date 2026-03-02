import {
  Alert,
  Box,
  Button,
  Chip,
  Link as MuiLink,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import UserAvatarCell from '../components/UserAvatarCell';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';
import { API_BASE } from '../shared/api';

type DonationStatus = 'pending' | 'completed' | 'failed' | 'cancelled';
type DonationCurrency = 'toman' | 'usd';
type DonationProvider = 'zarinpal' | 'tether';

type DonationDetail = {
  id: number;
  userId: number;
  optionId?: number;
  kind: 'donation';
  currency: DonationCurrency;
  amount: number;
  provider: DonationProvider;
  status: DonationStatus;
  reference?: string;
  gatewayUrl?: string;
  metadata?: Record<string, unknown>;
  completedAt?: string;
  createdAt?: string;
  updatedAt?: string;
  user?: {
    id: number;
    telegramId: number;
    username?: string | null;
    displayName?: string | null;
    photoUrl?: string | null;
  };
  option?: {
    id: number;
    title?: Record<string, string>;
    titleText?: string;
  };
};

function DonationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const apiFetch = useAuthorizedFetch();
  const language = i18n.language?.startsWith('fa') ? 'fa' : 'en';
  const [donation, setDonation] = useState<DonationDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const formatDate = useCallback(
    (value?: string | null) => {
      if (!value) return '—';
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return '—';
      return new Intl.DateTimeFormat(language === 'fa' ? 'fa-IR' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date);
    },
    [language],
  );

  const resolveOptionTitle = useCallback(
    (title?: string | Record<string, string>) => {
      if (!title) return '—';
      if (typeof title === 'string') return title;
      if (title[language]) return title[language];
      const fallback = language === 'fa' ? title.en : title.fa;
      return fallback ?? Object.values(title)[0] ?? '—';
    },
    [language],
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!id) return;
      const donationId = Number(id);
      if (!Number.isInteger(donationId) || donationId <= 0) {
        setLoading(false);
        setError(t('donations.detail.invalidId'));
        setDonation(null);
        return;
      }
      setLoading(true);
      setError(null);
      setDonation(null);
      try {
        const response = await apiFetch(`${API_BASE}/donations/${donationId}`);
        if (response.status === 404) {
          throw new Error(t('donations.detail.notFound'));
        }
        if (!response.ok) {
          const text = await response.text();
          throw new Error(text || `Status ${response.status}`);
        }
        const body = (await response.json()) as DonationDetail;
        if (active) {
          setDonation(body ?? null);
        }
      } catch (err) {
        if (active) {
          setError((err as Error).message);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [apiFetch, id, t]);

  const metadataJson = useMemo(
    () => JSON.stringify(donation?.metadata ?? {}, null, 2),
    [donation?.metadata],
  );
  const rawJson = useMemo(() => JSON.stringify(donation ?? {}, null, 2), [donation]);

  const statusColor: Record<DonationStatus, 'default' | 'warning' | 'success' | 'error'> = {
    pending: 'warning',
    completed: 'success',
    failed: 'error',
    cancelled: 'default',
  };

  return (
    <Stack spacing={2}>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', md: 'center' }}
        spacing={2}
      >
        <Typography variant="h5" className="font-semibold">
          {t('donations.detail.title', { id: donation?.id ?? id ?? '—' })}
        </Typography>
        <Button component={Link} to="/donations/transactions" variant="outlined">
          {t('donations.detail.back')}
        </Button>
      </Stack>

      {error ? <Alert severity="error">{error}</Alert> : null}

      {loading ? (
        <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
          <Typography>{t('donations.detail.loading')}</Typography>
        </Paper>
      ) : null}

      {!loading && !error && !donation ? (
        <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
          <Typography>{t('donations.detail.notFound')}</Typography>
        </Paper>
      ) : null}

      {!loading && !error && donation ? (
        <>
          <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
            <Stack spacing={1.25}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="subtitle1" className="font-semibold">
                  {t('donations.detail.summary')}
                </Typography>
                <Chip
                  size="small"
                  label={t(`donations.status.${donation.status}`)}
                  color={statusColor[donation.status]}
                />
                <Chip
                  size="small"
                  color={donation.provider === 'zarinpal' ? 'primary' : 'secondary'}
                  label={t(`donations.provider.${donation.provider}`)}
                />
              </Stack>
              <Typography variant="body2">
                {t('donations.detail.id')}: <span className="font-medium">#{donation.id}</span>
              </Typography>
              <Typography variant="body2">
                {t('donations.detail.amount')}:{' '}
                <span className="font-medium">
                  {donation.amount?.toLocaleString(language === 'fa' ? 'fa-IR' : 'en-US', {
                    maximumFractionDigits: donation.currency === 'usd' ? 2 : 0,
                    minimumFractionDigits: donation.currency === 'usd' ? 2 : 0,
                  })}{' '}
                  {donation.currency === 'usd'
                    ? t('donations.currency.usd')
                    : t('donations.currency.toman')}
                </span>
              </Typography>
              <Typography variant="body2">
                {t('donations.detail.createdAt')}: {formatDate(donation.createdAt)}
              </Typography>
              <Typography variant="body2">
                {t('donations.detail.updatedAt')}: {formatDate(donation.updatedAt)}
              </Typography>
              <Typography variant="body2">
                {t('donations.detail.completedAt')}: {formatDate(donation.completedAt)}
              </Typography>
            </Stack>
          </Paper>

          <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
            <Stack spacing={1.5}>
              <Typography variant="subtitle1" className="font-semibold">
                {t('donations.columns.user')}
              </Typography>
              <Typography variant="body2">
                {t('donations.filters.user')}: <span className="font-medium">#{donation.userId}</span>
              </Typography>
              {donation.user ? (
                <UserAvatarCell user={donation.user} fallbackLabel="—" />
              ) : (
                <Typography variant="body2" color="text.secondary">
                  —
                </Typography>
              )}
            </Stack>
          </Paper>

          <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
            <Stack spacing={1.25}>
              <Typography variant="subtitle1" className="font-semibold">
                {t('donations.detail.payment')}
              </Typography>
              <Typography variant="body2">
                {t('donations.columns.option')}:{' '}
                <span className="font-medium">
                  {resolveOptionTitle(
                    (donation.option?.title ??
                      (donation.metadata as Record<string, unknown> | undefined)?.optionTitles ??
                      (donation.metadata as Record<string, unknown> | undefined)?.optionTitle ??
                      donation.option?.titleText) as string | Record<string, string> | undefined,
                  )}
                </span>
              </Typography>
              <Typography variant="body2">
                {t('donations.detail.reference')}: <span className="font-medium">{donation.reference ?? '—'}</span>
              </Typography>
              <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>
                {t('donations.detail.gatewayUrl')}:{' '}
                {donation.gatewayUrl ? (
                  <MuiLink href={donation.gatewayUrl} target="_blank" rel="noreferrer">
                    {donation.gatewayUrl}
                  </MuiLink>
                ) : (
                  '—'
                )}
              </Typography>

              <Stack spacing={0.75}>
                <Typography variant="body2" className="font-semibold">
                  {t('donations.detail.metadata')}
                </Typography>
                <Paper variant="outlined" sx={{ p: 1.5 }}>
                  <Box
                    component="pre"
                    sx={{
                      m: 0,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                      fontSize: 13,
                    }}
                  >
                    {metadataJson}
                  </Box>
                </Paper>
              </Stack>

              <Stack spacing={0.75}>
                <Typography variant="body2" className="font-semibold">
                  {t('donations.detail.raw')}
                </Typography>
                <Paper variant="outlined" sx={{ p: 1.5 }}>
                  <Box
                    component="pre"
                    sx={{
                      m: 0,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                      fontSize: 13,
                    }}
                  >
                    {rawJson}
                  </Box>
                </Paper>
              </Stack>
            </Stack>
          </Paper>
        </>
      ) : null}
    </Stack>
  );
}

export default DonationDetailPage;
