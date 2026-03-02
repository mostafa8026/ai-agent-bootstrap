import {
  Alert,
  Box,
  Button,
  Chip,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { DataGrid, GridColDef, GridPaginationModel } from '@mui/x-data-grid';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import UserIdentityCell from '../components/UserIdentityCell';
import UserSelect from '../components/UserSelect';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';
import { API_BASE } from '../shared/api';

type DonationStatus = 'pending' | 'completed' | 'failed' | 'cancelled';
type DonationCurrency = 'toman' | 'usd';

type Donation = {
  id: number;
  currency: DonationCurrency;
  amount: number;
  provider: 'zarinpal' | 'tether';
  status: DonationStatus;
  reference?: string;
  createdAt?: string;
  metadata?: Record<string, unknown>;
  user?: {
    id?: number;
    telegramId: number;
    username?: string;
    displayName?: string;
    photoUrl?: string;
  };
  option?: {
    id?: number;
    title?: Record<string, string>;
    titleText?: string;
  };
};

type Donor = {
  userId: number;
  telegramId: number;
  username?: string;
  displayName?: string;
  totalToman: number;
  totalUsd: number;
};

function DonationsTransactionsPage() {
  const { t, i18n } = useTranslation();
  const apiFetch = useAuthorizedFetch();
  const language = i18n.language?.startsWith('fa') ? 'fa' : 'en';
  const [rows, setRows] = useState<Donation[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterUserId, setFilterUserId] = useState('');
  const [filterStatus, setFilterStatus] = useState<DonationStatus | 'all'>('all');
  const [filterCurrency, setFilterCurrency] = useState<DonationCurrency | 'all'>('all');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [paginationModel, setPaginationModel] = useState<GridPaginationModel>({
    page: 0,
    pageSize: 25,
  });
  const filtersRef = useRef({
    filterUserId,
    filterStatus,
    filterCurrency,
    filterFrom,
    filterTo,
    minAmount,
    maxAmount,
  });

  const [topDonors, setTopDonors] = useState<Donor[]>([]);
  const [topLoading, setTopLoading] = useState(false);

  const formatDate = useCallback(
    (value: string | Date | undefined) => {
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

  const resolveOptionTitle = useCallback(
    (title?: string | Record<string, string>) => {
      if (!title) return t('donations.noData');
      if (typeof title === 'string') return title;
      if (title[language]) return title[language];
      const fallback = language === 'fa' ? title.en : title.fa;
      return fallback ?? Object.values(title)[0] ?? t('donations.noData');
    },
    [language, t]
  );

  const fetchTransactions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        skip: String(paginationModel.page * paginationModel.pageSize),
        take: String(paginationModel.pageSize),
      });
      if (filterUserId) qs.append('userId', filterUserId);
      if (filterStatus !== 'all') qs.append('status', filterStatus);
      if (filterCurrency !== 'all') qs.append('currency', filterCurrency);
      if (filterFrom) qs.append('from', filterFrom);
      if (filterTo) qs.append('to', filterTo);
      if (minAmount) qs.append('minAmount', minAmount);
      if (maxAmount) qs.append('maxAmount', maxAmount);
      const response = await apiFetch(`${API_BASE}/donations?${qs.toString()}`);
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const body = await response.json();
      setRows(body?.data ?? []);
      setTotal(body?.total ?? 0);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [
    filterCurrency,
    filterFrom,
    filterStatus,
    filterTo,
    filterUserId,
    maxAmount,
    minAmount,
    paginationModel.page,
    paginationModel.pageSize,
    apiFetch,
  ]);

  useEffect(() => {
    const filtersChanged =
      filtersRef.current.filterUserId !== filterUserId ||
      filtersRef.current.filterStatus !== filterStatus ||
      filtersRef.current.filterCurrency !== filterCurrency ||
      filtersRef.current.filterFrom !== filterFrom ||
      filtersRef.current.filterTo !== filterTo ||
      filtersRef.current.minAmount !== minAmount ||
      filtersRef.current.maxAmount !== maxAmount;

    if (filtersChanged && paginationModel.page !== 0) {
      setPaginationModel((prev) => ({ ...prev, page: 0 }));
      filtersRef.current = {
        filterUserId,
        filterStatus,
        filterCurrency,
        filterFrom,
        filterTo,
        minAmount,
        maxAmount,
      };
      return;
    }
    void fetchTransactions();
    filtersRef.current = {
      filterUserId,
      filterStatus,
      filterCurrency,
      filterFrom,
      filterTo,
      minAmount,
      maxAmount,
    };
  }, [
    fetchTransactions,
    filterCurrency,
    filterFrom,
    filterStatus,
    filterTo,
    filterUserId,
    maxAmount,
    minAmount,
    paginationModel.page,
    paginationModel.pageSize,
  ]);

  useEffect(() => {
    let active = true;
    const loadTop = async () => {
      setTopLoading(true);
      try {
        const response = await apiFetch(`${API_BASE}/donations/top?take=50`);
        if (!response.ok) throw new Error(`Status ${response.status}`);
        const body = await response.json();
        if (active) setTopDonors(body ?? []);
      } catch {
        if (active) setTopDonors([]);
      } finally {
        if (active) setTopLoading(false);
      }
    };
    void loadTop();
    return () => {
      active = false;
    };
  }, [apiFetch]);

  const columns: GridColDef[] = useMemo(
    () => [
      {
        field: 'user',
        headerName: t('donations.columns.user'),
        flex: 1,
        renderCell: ({ row }) => <UserIdentityCell user={row.user} fallbackLabel="—" />,
      },
      {
        field: 'option',
        headerName: t('donations.columns.option'),
        flex: 1,
        renderCell: ({ row }) => {
          const source =
            row.option?.title ??
            (row.metadata as Record<string, unknown> | undefined)?.optionTitles ??
            (row.metadata as Record<string, unknown> | undefined)?.optionTitle ??
            row.option?.titleText;
          return (
            <Typography variant="body2">
              {resolveOptionTitle(source)}
            </Typography>
          );
        },
      },
      {
        field: 'amount',
        headerName: t('donations.columns.amount'),
        width: 160,
        renderCell: ({ row }) => (
          <Typography variant="body2" className="font-medium">
            {row.amount?.toLocaleString(language === 'fa' ? 'fa-IR' : 'en-US', {
              maximumFractionDigits: row.currency === 'usd' ? 2 : 0,
              minimumFractionDigits: row.currency === 'usd' ? 2 : 0,
            })}{' '}
            {row.currency === 'usd'
              ? t('donations.currency.usd')
              : t('donations.currency.toman')}
          </Typography>
        ),
      },
      {
        field: 'provider',
        headerName: t('donations.columns.provider'),
        width: 150,
        renderCell: ({ value }) => (
          <Chip
            size="small"
            color={value === 'zarinpal' ? 'primary' : 'secondary'}
            label={t(`donations.provider.${value as string}`)}
          />
        ),
      },
      {
        field: 'status',
        headerName: t('donations.columns.status'),
        width: 140,
        renderCell: ({ value }) => (
          <Chip
            size="small"
            color={
              value === 'completed' ? 'success' : value === 'failed' ? 'error' : 'default'
            }
            label={t(`donations.status.${value as string}`)}
          />
        ),
      },
      {
        field: 'createdAt',
        headerName: t('donations.columns.createdAt'),
        width: 200,
        renderCell: ({ value }) => formatDate(value as string | Date | undefined),
      },
      {
        field: 'actions',
        headerName: '',
        width: 140,
        sortable: false,
        filterable: false,
        renderCell: ({ row }) => (
          <Button
            component={RouterLink}
            to={`/donations/transactions/${row.id}`}
            variant="outlined"
            size="small"
          >
            {t('donations.actions.view')}
          </Button>
        ),
      },
    ],
    [formatDate, language, resolveOptionTitle, t]
  );

  return (
    <Stack spacing={2} sx={{ flex: 1, minHeight: 0 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="h5" className="font-semibold">
          {t('nav.donationTransactions')}
        </Typography>
        <Button component={RouterLink} to="/donations" variant="text">
          {t('nav.donationOptions')}
        </Button>
      </Stack>

      <Stack direction={{ xs: 'column', lg: 'row' }} spacing={2} alignItems="stretch">
        <Paper
          className="panel"
          elevation={0}
          sx={{ p: 2, borderRadius: 2, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
        >
          <Stack spacing={0.5} sx={{ mb: 1 }}>
            <Typography variant="h6" className="font-semibold">
              {t('donations.transactionsTitle')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('donations.transactionsSubtitle', { defaultValue: t('donations.transactionsTitle') })}
            </Typography>
          </Stack>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            spacing={2}
            alignItems={{ md: 'center' }}
            justifyContent="space-between"
            sx={{ mb: 2 }}
          >
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} flex={1}>
              <UserSelect
                label={t('donations.filters.user')}
                value={filterUserId}
                onChange={setFilterUserId}
                disabled={loading}
              />
              <TextField
                select
                size="small"
                label={t('donations.filters.status')}
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as DonationStatus | 'all')}
                sx={{ minWidth: 140 }}
                disabled={loading}
              >
                <MenuItem value="all">{t('donations.filters.all')}</MenuItem>
                <MenuItem value="pending">{t('donations.status.pending')}</MenuItem>
                <MenuItem value="completed">{t('donations.status.completed')}</MenuItem>
                <MenuItem value="failed">{t('donations.status.failed')}</MenuItem>
                <MenuItem value="cancelled">{t('donations.status.cancelled')}</MenuItem>
              </TextField>
              <TextField
                select
                size="small"
                label={t('donations.filters.currency')}
                value={filterCurrency}
                onChange={(e) => setFilterCurrency(e.target.value as DonationCurrency | 'all')}
                sx={{ minWidth: 140 }}
                disabled={loading}
              >
                <MenuItem value="all">{t('donations.filters.all')}</MenuItem>
                <MenuItem value="toman">{t('donations.currency.toman')}</MenuItem>
                <MenuItem value="usd">{t('donations.currency.usd')}</MenuItem>
              </TextField>
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={1}>
              <Button variant="outlined" onClick={() => {
                setFilterUserId('');
                setFilterStatus('all');
                setFilterCurrency('all');
                setFilterFrom('');
                setFilterTo('');
                setMinAmount('');
                setMaxAmount('');
              }}>
                {t('donations.filters.clear')}
              </Button>
              <Button variant="contained" onClick={() => void fetchTransactions()} disabled={loading}>
                {t('donations.refresh')}
              </Button>
            </Stack>
          </Stack>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }}>
            <TextField
              type="date"
              size="small"
              label={t('donations.filters.from')}
              InputLabelProps={{ shrink: true }}
              value={filterFrom}
              onChange={(e) => setFilterFrom(e.target.value)}
              disabled={loading}
            />
            <TextField
              type="date"
              size="small"
              label={t('donations.filters.to')}
              InputLabelProps={{ shrink: true }}
              value={filterTo}
              onChange={(e) => setFilterTo(e.target.value)}
              disabled={loading}
            />
            <TextField
              type="number"
              size="small"
              label={t('donations.filters.min')}
              value={minAmount}
              onChange={(e) => setMinAmount(e.target.value)}
              disabled={loading}
            />
            <TextField
              type="number"
              size="small"
              label={t('donations.filters.max')}
              value={maxAmount}
              onChange={(e) => setMaxAmount(e.target.value)}
              disabled={loading}
            />
          </Stack>
          {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
          <div style={{ flex: 1, minHeight: 0, width: '100%' }}>
            <DataGrid
              rows={rows}
              columns={columns}
              getRowId={(row) => row.id}
              paginationMode="server"
              rowCount={total}
              loading={loading}
              disableRowSelectionOnClick
              pageSizeOptions={[10, 25, 50]}
              paginationModel={paginationModel}
              onPaginationModelChange={setPaginationModel}
              sx={{ height: '100%', backgroundColor: 'background.paper' }}
            />
          </div>
        </Paper>

        <Paper
          className="panel"
          elevation={0}
          sx={{
            p: 2,
            borderRadius: 2,
            width: { xs: '100%', lg: 360 },
            flexShrink: 0,
            alignSelf: 'stretch',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
            <Typography variant="h6" className="font-semibold">
              {t('donations.leaderboardTitle')}
            </Typography>
            <Button
              variant="text"
              onClick={async () => {
                setTopLoading(true);
                try {
                  const resp = await apiFetch(`${API_BASE}/donations/top?take=50`);
                  const body = await resp.json();
                  setTopDonors(body ?? []);
                } catch {
                  setTopDonors([]);
                } finally {
                  setTopLoading(false);
                }
              }}
            >
              {t('donations.refresh')}
            </Button>
          </Stack>
          {topLoading ? (
            <Typography variant="body2" color="text.secondary">
              {t('donations.loading')}
            </Typography>
          ) : null}
          {!topLoading && !topDonors.length ? (
            <Typography variant="body2" color="text.secondary">
              {t('donations.noData')}
            </Typography>
          ) : null}
          <Stack spacing={1} sx={{ overflowY: 'auto' }}>
            {topDonors.map((donor, index) => (
              <Box
                key={`${donor.userId}-${donor.telegramId}-${index}`}
                className="card-row"
              >
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography className="font-medium">
                    #{index + 1}{' '}
                    {donor.displayName || donor.username || `ID ${donor.telegramId}`}
                  </Typography>
                  <Stack direction="row" spacing={1}>
                    <Chip
                      size="small"
                      color="primary"
                      label={`${t('donations.currency.toman')}: ${Math.round(
                        donor.totalToman ?? 0
                      ).toLocaleString(language === 'fa' ? 'fa-IR' : 'en-US')}`}
                    />
                    <Chip
                      size="small"
                      color="secondary"
                      label={`${t('donations.currency.usd')}: ${(donor.totalUsd ?? 0).toLocaleString(
                        language === 'fa' ? 'fa-IR' : 'en-US',
                        { maximumFractionDigits: 2, minimumFractionDigits: 2 }
                      )}`}
                    />
                  </Stack>
                </Stack>
              </Box>
            ))}
          </Stack>
        </Paper>
      </Stack>
    </Stack>
  );
}

export default DonationsTransactionsPage;
