import {
  Alert,
  Button,
  Checkbox,
  Chip,
  FormControl,
  FormControlLabel,
  InputLabel,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { DataGrid, GridColDef, GridPaginationModel } from '@mui/x-data-grid';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { formatResponseTime } from '../shared/formatting';
import { API_BASE } from '../shared/api';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';
import { type UrlStateSchema, useUrlQueryState } from '../shared/useUrlQueryState';
import UserSelect from '../components/UserSelect';
import UserAvatarCell from '../components/UserAvatarCell';

const TICKET_STATES = [
  'open',
  'in_progress',
  'answered',
  'answered_back_by_user',
  'closed',
] as const;
type TicketState = (typeof TICKET_STATES)[number];

const DEFAULT_TICKET_STATES: TicketState[] = [
  'open',
  'in_progress',
  'answered',
  'answered_back_by_user',
];
const DEFAULT_TICKETS_PAGE_SIZE = 20;
const TICKET_PAGE_SIZES = [10, 20, 50] as const;

type TicketsUrlState = {
  search: string;
  states: TicketState[];
  includeClosed: boolean;
  userId: string;
  page: number;
  pageSize: number;
};

const normalizeTicketStates = (states: readonly TicketState[]): TicketState[] => {
  const selected = new Set(states);
  return TICKET_STATES.filter((state) => selected.has(state));
};

const parseTicketStates = (raw: string | null): TicketState[] => {
  if (!raw) {
    return [...DEFAULT_TICKET_STATES];
  }
  const parsed = raw
    .split(',')
    .map((state) => state.trim())
    .filter((state): state is TicketState =>
      (TICKET_STATES as readonly string[]).includes(state)
    );
  const normalized = normalizeTicketStates(parsed);
  return normalized.length ? normalized : [...DEFAULT_TICKET_STATES];
};

const serializeTicketStates = (states: TicketState[]): string | null => {
  const normalized = normalizeTicketStates(states);
  const isDefault =
    normalized.length === DEFAULT_TICKET_STATES.length &&
    normalized.every((state, index) => state === DEFAULT_TICKET_STATES[index]);
  return isDefault ? null : normalized.join(',');
};

const parseTicketsPage = (value: string | null): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const parseTicketsPageSize = (value: string | null): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return TICKET_PAGE_SIZES.includes(parsed as (typeof TICKET_PAGE_SIZES)[number])
    ? parsed
    : DEFAULT_TICKETS_PAGE_SIZE;
};

const normalizeUserIdFilter = (value: string | null | undefined): string => {
  const parsed = Number.parseInt((value ?? '').trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? String(parsed) : '';
};

const ticketsUrlStateSchema: UrlStateSchema<TicketsUrlState> = {
  search: {
    parse: (raw) => raw ?? '',
    serialize: (value) => {
      const trimmed = value.trim();
      return trimmed ? trimmed : null;
    },
  },
  states: {
    parse: (raw) => parseTicketStates(raw),
    serialize: (value) => serializeTicketStates(value),
  },
  includeClosed: {
    parse: (raw) => raw === 'true',
    serialize: (value) => (value ? 'true' : null),
  },
  userId: {
    parse: (raw) => normalizeUserIdFilter(raw),
    serialize: (value) => {
      const normalized = normalizeUserIdFilter(value);
      return normalized || null;
    },
  },
  page: {
    parse: (raw) => parseTicketsPage(raw),
    serialize: (value) => (value > 0 ? String(value) : null),
  },
  pageSize: {
    parse: (raw) => parseTicketsPageSize(raw),
    serialize: (value) =>
      value !== DEFAULT_TICKETS_PAGE_SIZE ? String(value) : null,
  },
};

type TicketListItem = {
  id: number;
  publicId: string;
  state: TicketState;
  user?: { id: number; telegramId: number; username?: string | null; displayName?: string | null };
  lastMessageAt?: string;
  updatedAt?: string;
  createdAt?: string;
  firstResponseSeconds?: number | null;
};

function TicketsPage() {
  const { t, i18n } = useTranslation();
  const apiFetch = useAuthorizedFetch();
  const [urlState, setUrlState] = useUrlQueryState(ticketsUrlStateSchema, {
    replace: true,
  });
  const language = i18n.language?.startsWith('fa') ? 'fa' : 'en';
  const [tickets, setTickets] = useState<TicketListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const search = urlState.search;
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

  const stateOptions = useMemo(
    () => [
      { value: 'open' as TicketState, label: t('tickets.state.open') },
      { value: 'in_progress' as TicketState, label: t('tickets.state.inProgress') },
      { value: 'answered' as TicketState, label: t('tickets.state.answered') },
      { value: 'answered_back_by_user' as TicketState, label: t('tickets.state.answeredBack') },
      { value: 'closed' as TicketState, label: t('tickets.state.closed') },
    ],
    [t]
  );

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
        const normalizedSearch = search.trim();
        if (normalizedSearch) {
          qs.set('search', normalizedSearch);
        }
        if (urlState.states.length) {
          qs.set('states', normalizeTicketStates(urlState.states).join(','));
        }
        if (urlState.userId) {
          qs.set('userId', urlState.userId);
        }
        qs.set('includeClosed', urlState.includeClosed ? 'true' : 'false');
        const response = await apiFetch(`${API_BASE}/tickets?${qs.toString()}`);
        if (!response.ok) {
          throw new Error(`Status ${response.status}`);
        }
        const body = await response.json();
        if (active) {
          setTickets(body?.data ?? []);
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
    search,
    urlState.includeClosed,
    urlState.states,
    urlState.userId,
  ]);

  const stateChip = (state: TicketState) => {
    const labels: Record<TicketState, string> = {
      open: t('tickets.state.open'),
      in_progress: t('tickets.state.inProgress'),
      answered: t('tickets.state.answered'),
      answered_back_by_user: t('tickets.state.answeredBack'),
      closed: t('tickets.state.closed'),
    };
    const color: Record<TicketState, 'default' | 'info' | 'success' | 'warning' | 'error'> = {
      open: 'info',
      in_progress: 'warning',
      answered: 'success',
      answered_back_by_user: 'warning',
      closed: 'default',
    };
    return <Chip label={labels[state]} size="small" color={color[state]} variant={state === 'closed' ? 'outlined' : 'filled'} />;
  };

  const columns: GridColDef[] = useMemo(
    () => [
      { field: 'publicId', headerName: t('tickets.columns.id'), width: 120 },
      {
        field: 'user',
        headerName: t('tickets.columns.user'),
        flex: 1,
        minWidth: 240,
        renderCell: ({ row }) => <UserAvatarCell user={row.user} fallbackLabel="—" />,
      },
      {
        field: 'state',
        headerName: t('tickets.columns.state'),
        width: 160,
        renderCell: ({ value }) => stateChip(value as TicketState),
      },
      {
        field: 'lastMessageAt',
        headerName: t('tickets.columns.updated'),
        width: 200,
        renderCell: ({ value }) => <Typography>{formatDate(value as string)}</Typography>,
      },
      {
        field: 'firstResponseSeconds',
        headerName: t('tickets.columns.responseTime'),
        width: 180,
        renderCell: ({ value }) => (
          <Typography>{formatResponseTime(value as number | null, i18n.language)}</Typography>
        ),
      },
      {
        field: 'actions',
        headerName: '',
        width: 160,
        renderCell: ({ row }) => (
          <Button variant="outlined" size="small" component={Link} to={`/tickets/${row.publicId}`}>
            {t('tickets.actions.view')}
          </Button>
        ),
      },
    ],
    [formatDate, t]
  );

  return (
    <Stack spacing={2} sx={{ flex: 1, minHeight: 0 }}>
      <Typography variant="h5" className="font-semibold">
        {t('tickets.title')}
      </Typography>
      {error ? <Alert severity="error">{error}</Alert> : null}
      <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="center">
          <TextField
            label={t('tickets.filters.search')}
            value={search}
            onChange={(e) =>
              setUrlState({
                search: e.target.value,
                page: 0,
              })
            }
            fullWidth
            size="small"
          />
          <Stack sx={{ width: { xs: '100%', md: 680 } }}>
            <UserSelect
              label={t('tickets.filters.user')}
              value={urlState.userId}
              onChange={(value) =>
                setUrlState({
                  userId: normalizeUserIdFilter(value),
                  page: 0,
                })
              }
            />
          </Stack>
          <FormControl size="small" sx={{ minWidth: 200 }}>
            <InputLabel id="ticket-state-filter-label">{t('tickets.columns.state')}</InputLabel>
            <Select
              labelId="ticket-state-filter-label"
              multiple
              value={urlState.states}
              label={t('tickets.columns.state')}
              onChange={(event) => {
                const rawValue = event.target.value;
                const joined = Array.isArray(rawValue)
                  ? rawValue.join(',')
                  : String(rawValue ?? '');
                const nextStates = parseTicketStates(joined);
                setUrlState({
                  states: nextStates,
                  includeClosed: nextStates.includes('closed'),
                  page: 0,
                });
              }}
              renderValue={(selected) =>
                stateOptions
                  .filter((opt) => selected.includes(opt.value))
                  .map((opt) => opt.label)
                  .join(', ')
              }
            >
              {stateOptions.map((opt) => (
                <MenuItem key={opt.value} value={opt.value}>
                  <Checkbox checked={urlState.states.includes(opt.value)} />
                  <ListItemText primary={opt.label} />
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControlLabel
            control={
              <Switch
                checked={urlState.includeClosed}
                onChange={(e) => {
                  const nextIncludeClosed = e.target.checked;
                  setUrlState((prev) => ({
                    includeClosed: nextIncludeClosed,
                    states: nextIncludeClosed
                      ? prev.states.includes('closed')
                        ? prev.states
                        : normalizeTicketStates([...prev.states, 'closed'])
                      : prev.states.filter((state) => state !== 'closed'),
                    page: 0,
                  }));
                }}
              />
            }
            label={t('tickets.filters.includeClosed')}
          />
          <Button
            variant="outlined"
            onClick={() => {
              setUrlState({
                search: '',
                states: [...DEFAULT_TICKET_STATES],
                includeClosed: false,
                userId: '',
                page: 0,
                pageSize: DEFAULT_TICKETS_PAGE_SIZE,
              });
            }}
          >
            {t('tickets.filters.clear')}
          </Button>
        </Stack>
      </Paper>
      <Paper
        className="panel"
        elevation={0}
        sx={{ p: 2, borderRadius: 2, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
      >
        <div style={{ flex: 1, minHeight: 0, width: '100%' }}>
          <DataGrid
            rows={tickets}
            columns={columns}
            loading={loading}
            rowCount={total}
            paginationMode="server"
            paginationModel={paginationModel}
            onPaginationModelChange={(model) =>
              setUrlState({
                page: model.page,
                pageSize: model.pageSize,
              })
            }
            disableRowSelectionOnClick
            pageSizeOptions={[...TICKET_PAGE_SIZES]}
            sx={{ height: '100%' }}
          />
        </div>
      </Paper>
    </Stack>
  );
}

export default TicketsPage;
