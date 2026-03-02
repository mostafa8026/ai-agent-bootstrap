import {
  Alert,
  Button,
  Chip,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { DataGrid, GridColDef, GridPaginationModel } from '@mui/x-data-grid';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { API_BASE } from '../shared/api';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';
import UserAvatarCell from '../components/UserAvatarCell';
import UserSelect from '../components/UserSelect';
import { type UrlStateSchema, useUrlQueryState } from '../shared/useUrlQueryState';

type OutboundState = 'init' | 'ready' | 'in_progress' | 'sent' | 'error';

type OutboundRow = {
  id: number;
  ticketId?: number;
  ticketPublicId?: string;
  userId?: number;
  user?: {
    id: number;
    telegramId: number;
    username?: string | null;
    displayName?: string | null;
  };
  chatId: number;
  state: OutboundState;
  errorReason?: string;
  createdAt?: string;
  updatedAt?: string;
};

type MessageStateFilter = OutboundState | 'all';

type MessagesUrlState = {
  state: MessageStateFilter;
  ticket: string;
  userId: string;
  page: number;
  pageSize: number;
};

const MESSAGE_STATE_FILTERS: MessageStateFilter[] = [
  'all',
  'init',
  'ready',
  'in_progress',
  'sent',
  'error',
];
const DEFAULT_MESSAGES_PAGE_SIZE = 25;
const MESSAGE_PAGE_SIZES = [10, 25, 50] as const;

const normalizeIdFilter = (value: string | null | undefined): string => {
  const parsed = Number.parseInt((value ?? '').trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? String(parsed) : '';
};

const normalizeTicketFilter = (value: string | null | undefined): string =>
  (value ?? '').trim();

const parseMessageState = (value: string | null): MessageStateFilter =>
  value && MESSAGE_STATE_FILTERS.includes(value as MessageStateFilter)
    ? (value as MessageStateFilter)
    : 'all';

const parseMessagesPage = (value: string | null): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const parseMessagesPageSize = (value: string | null): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return MESSAGE_PAGE_SIZES.includes(parsed as (typeof MESSAGE_PAGE_SIZES)[number])
    ? parsed
    : DEFAULT_MESSAGES_PAGE_SIZE;
};

const messagesUrlStateSchema: UrlStateSchema<MessagesUrlState> = {
  state: {
    parse: (raw) => parseMessageState(raw),
    serialize: (value) => (value === 'all' ? null : value),
  },
  ticket: {
    key: 'ticketId',
    parse: (raw) => normalizeTicketFilter(raw),
    serialize: (value) => {
      const normalized = normalizeTicketFilter(value);
      return normalized || null;
    },
  },
  userId: {
    parse: (raw) => normalizeIdFilter(raw),
    serialize: (value) => {
      const normalized = normalizeIdFilter(value);
      return normalized || null;
    },
  },
  page: {
    parse: (raw) => parseMessagesPage(raw),
    serialize: (value) => (value > 0 ? String(value) : null),
  },
  pageSize: {
    parse: (raw) => parseMessagesPageSize(raw),
    serialize: (value) =>
      value !== DEFAULT_MESSAGES_PAGE_SIZE ? String(value) : null,
  },
};

function MessagesPage() {
  const { t, i18n } = useTranslation();
  const apiFetch = useAuthorizedFetch();
  const language = i18n.language?.startsWith('fa') ? 'fa' : 'en';
  const [urlState, setUrlState] = useUrlQueryState(messagesUrlStateSchema, {
    replace: true,
  });
  const [items, setItems] = useState<OutboundRow[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const paginationModel = useMemo<GridPaginationModel>(
    () => ({
      page: urlState.page,
      pageSize: urlState.pageSize,
    }),
    [urlState.page, urlState.pageSize]
  );

  const formatDate = (value?: string | null) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(language === 'fa' ? 'fa-IR' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({
          skip: String(paginationModel.page * paginationModel.pageSize),
          take: String(paginationModel.pageSize),
        });
        if (urlState.state !== 'all') {
          qs.set('states', urlState.state);
        }
        if (urlState.ticket) {
          qs.set('ticket', urlState.ticket);
        }
        if (urlState.userId) {
          qs.set('userId', urlState.userId);
        }
        const response = await apiFetch(`${API_BASE}/messages/outbound?${qs.toString()}`);
        if (!response.ok) throw new Error(`Status ${response.status}`);
        const body = await response.json();
        if (active) {
          setItems(body?.data ?? []);
          setTotal(body?.total ?? 0);
        }
      } catch (err) {
        if (active) setError((err as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [
    apiFetch,
    paginationModel.page,
    paginationModel.pageSize,
    urlState.state,
    urlState.ticket,
    urlState.userId,
  ]);

  const columns: GridColDef[] = useMemo(
    () => [
      { field: 'id', headerName: 'ID', width: 80 },
      {
        field: 'target',
        headerName: t('messages.columns.target'),
        flex: 1,
        minWidth: 180,
        renderCell: ({ row }) => {
          if (row.ticketPublicId || row.ticketId) {
            if (row.ticketPublicId) {
              return (
                <Button
                  component={Link}
                  to={`/tickets/${row.ticketPublicId}`}
                  size="small"
                  variant="text"
                >
                  {t('messages.columns.ticket')} {row.ticketPublicId}
                </Button>
              );
            }
            return (
              <Typography className="font-medium">
                {t('messages.columns.ticket')} #{row.ticketId}
              </Typography>
            );
          }
          return <Typography className="font-medium">{row.chatId}</Typography>;
        },
      },
      {
        field: 'username',
        headerName: t('messages.columns.username'),
        flex: 1.1,
        minWidth: 240,
        renderCell: ({ row }) => {
          if (!row.user) {
            return (
              <Typography variant="body2" color="text.secondary">
                —
              </Typography>
            );
          }

          return (
            <UserAvatarCell user={row.user} fallbackLabel="—" />
          );
        },
      },
      {
        field: 'state',
        headerName: t('messages.columns.state'),
        width: 140,
        renderCell: ({ value }) => {
          const color =
            value === 'error'
              ? 'error'
              : value === 'sent'
                ? 'success'
                : value === 'ready'
                  ? 'info'
                  : 'warning';
          return <Chip size="small" label={t(`messages.state.${value}`)} color={color as any} />;
        },
      },
      {
        field: 'errorReason',
        headerName: t('messages.columns.error'),
        flex: 1,
        minWidth: 220,
        renderCell: ({ value }) => (
          <Typography variant="body2" color="text.secondary">
            {value || '—'}
          </Typography>
        ),
      },
      {
        field: 'createdAt',
        headerName: t('messages.columns.created'),
        width: 180,
        renderCell: ({ value }) => <Typography>{formatDate(value as string)}</Typography>,
      },
      {
        field: 'updatedAt',
        headerName: t('messages.columns.updated'),
        width: 180,
        renderCell: ({ value }) => <Typography>{formatDate(value as string)}</Typography>,
      },
      {
        field: 'actions',
        headerName: t('messages.columns.actions'),
        width: 150,
        sortable: false,
        filterable: false,
        disableColumnMenu: true,
        renderCell: ({ row }) => (
          <Button variant="outlined" size="small" component={Link} to={`/messages/${row.id}`}>
            {t('messages.actions.view')}
          </Button>
        ),
      },
    ],
    [formatDate, t]
  );

  return (
    <Stack spacing={2} sx={{ flex: 1, minHeight: 0 }}>
      <Typography variant="h5" className="font-semibold">
        {t('messages.title')}
      </Typography>
      {error ? <Alert severity="error">{error}</Alert> : null}
      <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <Select
            value={urlState.state}
            onChange={(e) =>
              setUrlState({
                state: e.target.value as MessageStateFilter,
                page: 0,
              })
            }
            size="small"
          >
            <MenuItem value="all">{t('messages.filters.all')}</MenuItem>
            <MenuItem value="init">{t('messages.state.init')}</MenuItem>
            <MenuItem value="ready">{t('messages.state.ready')}</MenuItem>
            <MenuItem value="in_progress">{t('messages.state.in_progress')}</MenuItem>
            <MenuItem value="sent">{t('messages.state.sent')}</MenuItem>
            <MenuItem value="error">{t('messages.state.error')}</MenuItem>
          </Select>
          <TextField
            label={t('messages.filters.ticket')}
            value={urlState.ticket}
            onChange={(e) =>
              setUrlState({
                ticket: e.target.value,
                page: 0,
              })
            }
            size="small"
          />
          <Stack sx={{ width: { xs: '100%', md: 340 } }}>
            <UserSelect
              label={t('messages.filters.user')}
              value={urlState.userId}
              onChange={(value) =>
                setUrlState({
                  userId: normalizeIdFilter(value),
                  page: 0,
                })
              }
            />
          </Stack>
        </Stack>
      </Paper>
      <Paper
        className="panel"
        elevation={0}
        sx={{ p: 2, borderRadius: 2, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
      >
        <div style={{ flex: 1, minHeight: 0, width: '100%' }}>
          <DataGrid
            rows={items}
            columns={columns}
            rowCount={total}
            loading={loading}
            paginationMode="server"
            paginationModel={paginationModel}
            onPaginationModelChange={(next) =>
              setUrlState({
                page: next.page,
                pageSize: next.pageSize,
              })
            }
            pageSizeOptions={[...MESSAGE_PAGE_SIZES]}
            disableRowSelectionOnClick
            sx={{ height: '100%' }}
          />
        </div>
      </Paper>
    </Stack>
  );
}

export default MessagesPage;
