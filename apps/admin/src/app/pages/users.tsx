import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Chip,
  Checkbox,
  FormHelperText,
  IconButton,
  ListItemText,
  Paper,
  Snackbar,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import { DataGrid, GridColDef, GridPaginationModel } from '@mui/x-data-grid';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import Lightbox from '../components/Lightbox';
import SendIcon from '@mui/icons-material/Send';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import TextField from '@mui/material/TextField';
import { marked } from 'marked';
import { formatHtmlForTelegram } from '@app/telegram-html';
import MessageComposer, {
  InlineButtonInput,
  buildInlineKeyboard,
  validateInlineButtons,
  InlineButtonValidationError,
} from '../components/MessageComposer';
import { API_BASE } from '../shared/api';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';
import { type AdminRole, type AdminUser } from '../shared/admin-users';
import { type UrlStateSchema, useUrlQueryState } from '../shared/useUrlQueryState';
import UserIdentityCell from '../components/UserIdentityCell';

type MessageTarget =
  | { mode: 'single'; user: AdminUser }
  | {
      mode: 'broadcast';
      filters: {
        search?: string;
        language?: string;
        count: number;
      };
    };

type LanguageFilter = 'all' | 'fa' | 'en' | 'ar';
type UsersUrlState = {
  search: string;
  language: LanguageFilter;
  page: number;
  pageSize: number;
};

const DEFAULT_USERS_PAGE_SIZE = 25;
const USERS_PAGE_SIZES = [10, 25, 50, 100] as const;

const parseLanguageFilter = (value: string | null): LanguageFilter =>
  value === 'fa' || value === 'en' || value === 'ar' ? value : 'all';

const parseUsersPage = (value: string | null): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const parseUsersPageSize = (value: string | null): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return USERS_PAGE_SIZES.includes(parsed as (typeof USERS_PAGE_SIZES)[number])
    ? parsed
    : DEFAULT_USERS_PAGE_SIZE;
};

const usersUrlStateSchema: UrlStateSchema<UsersUrlState> = {
  search: {
    parse: (raw) => raw ?? '',
    serialize: (value) => {
      const trimmed = value.trim();
      return trimmed ? trimmed : null;
    },
  },
  language: {
    parse: (raw) => parseLanguageFilter(raw),
    serialize: (value) => (value === 'all' ? null : value),
  },
  page: {
    parse: (raw) => parseUsersPage(raw),
    serialize: (value) => (value > 0 ? String(value) : null),
  },
  pageSize: {
    parse: (raw) => parseUsersPageSize(raw),
    serialize: (value) =>
      value !== DEFAULT_USERS_PAGE_SIZE ? String(value) : null,
  },
};

function UsersPage() {
  const { t, i18n } = useTranslation();
  const apiFetch = useAuthorizedFetch();
  const [urlState, setUrlState] = useUrlQueryState(usersUrlStateSchema, {
    replace: true,
  });
  const language = i18n.language?.startsWith('fa') ? 'fa' : 'en';
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const search = urlState.search;
  const languageFilter = urlState.language;
  const [lightbox, setLightbox] = useState<{ src: string; caption?: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [messageTarget, setMessageTarget] = useState<MessageTarget | null>(null);
  const [accessTarget, setAccessTarget] = useState<AdminUser | null>(null);
  const [accessRoles, setAccessRoles] = useState<number[]>([]);
  const [accessUsername, setAccessUsername] = useState('');
  const [accessPassword, setAccessPassword] = useState('');
  const [accessError, setAccessError] = useState<string | null>(null);
  const [accessSaving, setAccessSaving] = useState(false);
  const paginationModel = useMemo<GridPaginationModel>(
    () => ({
      page: urlState.page,
      pageSize: urlState.pageSize,
    }),
    [urlState.page, urlState.pageSize]
  );
  const [availableRoles, setAvailableRoles] = useState<AdminRole[]>([]);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [rolesError, setRolesError] = useState<string | null>(null);

  useEffect(() => {
    if (accessTarget) {
      setAccessRoles((accessTarget.roles ?? []).map((role) => role.id));
      setAccessUsername(accessTarget.authUsername ?? '');
      setAccessPassword('');
      setAccessError(null);
    }
  }, [accessTarget]);

  useEffect(() => {
    let active = true;
    const loadRoles = async () => {
      setRolesLoading(true);
      setRolesError(null);
      try {
        const response = await apiFetch(`${API_BASE}/roles`);
        if (!response.ok) {
          const text = await response.text();
          throw new Error(text || `Status ${response.status}`);
        }
        const body = (await response.json()) as AdminRole[];
        if (active) {
          setAvailableRoles(body ?? []);
        }
      } catch (err) {
        if (active) {
          setRolesError((err as Error).message);
        }
      } finally {
        if (active) {
          setRolesLoading(false);
        }
      }
    };
    void loadRoles();
    return () => {
      active = false;
    };
  }, [apiFetch]);

  const formatDate = useCallback(
    (value: string | Date | null | undefined) => {
      if (!value) return '';
      const date = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(date.getTime())) return '';
      if (language === 'fa') {
        try {
          return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
            dateStyle: 'medium',
            timeStyle: 'short',
          }).format(date);
        } catch {
          // fall through to default if persian calendar is unavailable
        }
      }
      return new Intl.DateTimeFormat('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date);
    },
    [language]
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      setInfo(null);
      try {
        const skip = paginationModel.page * paginationModel.pageSize;
        const qs = new URLSearchParams({
          skip: String(skip),
          take: String(paginationModel.pageSize),
        });
        if (search.trim()) {
          qs.set('search', search.trim());
        }
        if (languageFilter !== 'all') {
          qs.set('language', languageFilter);
        }
        const response = await apiFetch(`${API_BASE}/users?${qs.toString()}`);
        if (!response.ok) {
          const text = await response.text();
          throw new Error(text || `Status ${response.status}`);
        }
        const body = await response.json();
        if (active) {
          setUsers(body?.data ?? []);
          setTotal(body?.total ?? 0);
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
  }, [apiFetch, languageFilter, paginationModel.page, paginationModel.pageSize, search]);

  useEffect(() => {
    if (accessTarget) {
      setAccessRoles((accessTarget.roles ?? []).map((role) => role.id));
      setAccessUsername(accessTarget.authUsername ?? '');
      setAccessPassword('');
      setAccessError(null);
    }
  }, [accessTarget]);

  const columns: GridColDef[] = useMemo(
    () => [
      {
        field: 'displayName',
        headerName: t('users.columns.name'),
        flex: 1.4,
        minWidth: 220,
        align: 'left',
        headerAlign: 'left',
        renderCell: ({ row }) => (
          <UserIdentityCell
            user={{
              id: row.id,
              telegramId: row.telegramId,
              username: row.username,
              displayName: row.displayName,
              photoUrl: row.photoUrl,
            }}
            onAvatarClick={(user) => {
              if (!user.photoUrl) return;
              setLightbox({
                src: user.photoUrl,
                caption: user.displayName ?? user.username ?? undefined,
              });
            }}
            secondaryExtra={
              <>
                <Tooltip title={t('users.actions.details')}>
                  <IconButton
                    component={Link}
                    to={`/users/${row.id}`}
                    size="small"
                    aria-label={t('users.actions.details')}
                    onClick={(event) => event.stopPropagation()}
                    sx={{ p: 0.25, fontSize: 16 }}
                  >
                    <OpenInNewRounded fontSize="inherit" />
                  </IconButton>
                </Tooltip>
                {row.languageCode ? (
                  <Chip
                    label={row.languageCode.toUpperCase()}
                    size="small"
                    variant="outlined"
                    sx={{ height: 20 }}
                  />
                ) : null}
              </>
            }
          />
        ),
      },
      {
        field: 'roles',
        headerName: t('users.columns.access'),
        flex: 1.1,
        minWidth: 200,
        align: 'left',
        headerAlign: 'left',
        renderCell: ({ row }) => {
          const roles: AdminRole[] = row.roles ?? [];
          const visibleRoles = roles.slice(0, 2);
          const extraCount = roles.length - visibleRoles.length;
          if (!roles.length) {
            return (
              <Stack spacing={0.5} className="w-full">
                <Chip label={t('users.types.regular')} size="small" variant="outlined" />
                <Typography variant="caption" color="text.secondary" className="font-mono">
                  {row.authUsername || '—'}
                </Typography>
              </Stack>
            );
          }
          return (
            <Stack spacing={0.5} className="w-full">
              <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                {visibleRoles.map((role) => (
                  <Chip
                    key={role.id}
                    label={role.name}
                    size="small"
                    color={role.key === 'admin' ? 'error' : 'default'}
                    sx={{ mb: 0.5 }}
                  />
                ))}
                {extraCount > 0 ? (
                  <Chip label={`+${extraCount}`} size="small" variant="outlined" sx={{ mb: 0.5 }} />
                ) : null}
              </Stack>
              <Typography variant="caption" color="text.secondary" className="font-mono" noWrap title={row.authUsername || '—'}>
                {row.authUsername || '—'}
              </Typography>
            </Stack>
          );
        },
      },
      {
        field: 'lastSeen',
        headerName: t('users.columns.activity'),
        flex: 1,
        minWidth: 200,
        align: 'left',
        headerAlign: 'left',
        renderCell: ({ row }) => {
          const createdText = `${t('users.columns.createdAt')}: ${formatDate(row.createdAt) || '—'}`;
          const lastText = `${t('users.columns.lastSeen')}: ${formatDate(row.lastSeen) || '—'}`;
          return (
            <Stack spacing={0} className="w-full">
              <Typography variant="body2" noWrap title={createdText}>
                {createdText}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap title={lastText}>
                {lastText}
              </Typography>
            </Stack>
          );
        },
      },
      {
        field: 'actions',
        headerName: '',
        width: 280,
        renderCell: ({ row }) => (
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              size="small"
              startIcon={<SendIcon fontSize="small" />}
              onClick={() => {
                setError(null);
                setInfo(null);
                setMessageTarget({ mode: 'single', user: row });
              }}
            >
              {t('users.actions.message')}
            </Button>
            <Button
              variant="outlined"
              size="small"
              onClick={() => {
                setError(null);
                setInfo(null);
                setAccessTarget(row);
              }}
            >
              {t('users.actions.access')}
            </Button>
            <Button
              variant="outlined"
              color="error"
              size="small"
              onClick={() => {
                setError(null);
                setInfo(null);
                setDeleteTarget(row);
              }}
            >
              {t('users.actions.delete')}
            </Button>
          </Stack>
        ),
      },
    ],
    [formatDate, t]
  );

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    setError(null);
    setInfo(null);
    try {
      const response = await apiFetch(`${API_BASE}/users/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const body = await response.text();
        throw new Error(body || `Status ${response.status}`);
      }
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      setTotal((prev) => Math.max(0, prev - 1));
      setInfo(t('users.deleteConfirm.success'));
      setDeleteTarget(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDeleteLoading(false);
    }
  };

  const saveAccess = async () => {
    if (!accessTarget) return;
    setAccessSaving(true);
    setAccessError(null);
    setError(null);
    setInfo(null);
    try {
      const body: Record<string, unknown> = {
        telegramId: accessTarget.telegramId,
        authUsername: accessUsername.trim() || null,
        roleIds: accessRoles,
      };
      if (accessPassword.trim()) {
        body.password = accessPassword.trim();
      }
      const response = await apiFetch(`${API_BASE}/users/access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const updated = (await response.json()) as AdminUser;
      setUsers((prev) =>
        prev.map((u) =>
          u.id === updated.id
            ? {
                ...u,
                ...updated,
              }
            : u
        )
      );
      setAccessTarget(null);
      setInfo(t('users.access.success'));
    } catch (err) {
      setAccessError((err as Error).message);
    } finally {
      setAccessSaving(false);
    }
  };

  return (
    <Stack spacing={2} sx={{ flex: 1, minHeight: 0 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1}>
        <Typography variant="h5" className="font-semibold">
          {t('users.title')}
        </Typography>
        <Button
          variant="contained"
          startIcon={<SendIcon />}
          disabled={loading || total === 0}
          onClick={() => {
            setError(null);
            setInfo(null);
            setMessageTarget({
              mode: 'broadcast',
              filters: {
                search: search.trim() || undefined,
                language: languageFilter !== 'all' ? languageFilter : undefined,
                count: total,
              },
            });
          }}
        >
          {t('users.messageDialog.broadcastTrigger')}
        </Button>
      </Stack>
      {error ? <Alert severity="error">{error}</Alert> : null}
      {info ? <Alert severity="success">{info}</Alert> : null}
      <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="center">
          <TextField
            label={t('users.filters.search')}
            name="user-search-query"
            value={search}
            onChange={(e) => {
              const nextSearch = e.target.value;
              setUrlState({ search: nextSearch, page: 0 });
            }}
            size="small"
            fullWidth
            autoComplete="off"
          />
          <FormControl size="small" sx={{ minWidth: 180 }}>
            <InputLabel id="language-filter-label">{t('users.filters.language')}</InputLabel>
            <Select
              labelId="language-filter-label"
              label={t('users.filters.language')}
              value={languageFilter}
              onChange={(e) => {
                setUrlState({
                  language: e.target.value as LanguageFilter,
                  page: 0,
                });
              }}
            >
              <MenuItem value="all">{t('users.filters.all')}</MenuItem>
              <MenuItem value="fa">{t('languages.fa')}</MenuItem>
              <MenuItem value="en">{t('languages.en')}</MenuItem>
              <MenuItem value="ar">{t('languages.ar')}</MenuItem>
            </Select>
          </FormControl>
          <Button
            variant="outlined"
            onClick={() => {
              setUrlState({
                search: '',
                language: 'all',
                page: 0,
              });
            }}
          >
            {t('users.filters.clear')}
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
            rows={users}
            columns={columns}
            density="comfortable"
            disableRowSelectionOnClick
            loading={loading}
            rowCount={total}
            paginationMode="server"
            paginationModel={paginationModel}
            onPaginationModelChange={(nextModel) => {
              setUrlState({
                page: nextModel.page,
                pageSize: nextModel.pageSize,
              });
            }}
            pageSizeOptions={[...USERS_PAGE_SIZES]}
            sx={{
              height: '100%',
            }}
          />
        </div>
      </Paper>
      <SendMessageDialog
        target={messageTarget}
        onClose={() => setMessageTarget(null)}
        onSent={(message) => {
          setError(null);
          setInfo(message);
        }}
        onError={(message) => setError(message)}
      />
      <Lightbox
        open={Boolean(lightbox)}
        src={lightbox?.src}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />
      <Dialog
        open={Boolean(accessTarget)}
        onClose={() => (!accessSaving ? setAccessTarget(null) : undefined)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{t('users.access.title')}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {accessError ? <Alert severity="error">{accessError}</Alert> : null}
            {rolesError ? <Alert severity="warning">{rolesError}</Alert> : null}
            <FormControl size="small" fullWidth disabled={rolesLoading}>
              <InputLabel id="user-roles-label">{t('users.access.roles')}</InputLabel>
              <Select
                labelId="user-roles-label"
                label={t('users.access.roles')}
                multiple
                value={accessRoles}
                onChange={(e) => {
                  const value = e.target.value as number[] | string;
                  setAccessRoles(Array.isArray(value) ? value : []);
                }}
                renderValue={(selected) => {
                  const selectedRoles = availableRoles.filter((role) =>
                    (selected as number[]).includes(role.id)
                  );
                  return selectedRoles.map((role) => role.name).join(', ');
                }}
              >
                {availableRoles.map((role) => (
                  <MenuItem key={role.id} value={role.id}>
                    <Checkbox checked={accessRoles.includes(role.id)} />
                    <ListItemText
                      primary={role.name}
                      secondary={role.description || role.key}
                    />
                  </MenuItem>
                ))}
              </Select>
              {rolesLoading ? <FormHelperText>{t('users.access.loadingRoles')}</FormHelperText> : null}
            </FormControl>
            <TextField
              label={t('users.access.username')}
              name="access-identity"
              value={accessUsername}
              onChange={(e) => setAccessUsername(e.target.value)}
              size="small"
              fullWidth
              autoComplete="new-username"
            />
            <TextField
              label={t('users.access.password')}
              name="access-secret"
              value={accessPassword}
              onChange={(e) => setAccessPassword(e.target.value)}
              type="password"
              size="small"
              fullWidth
              autoComplete="new-password"
              helperText={t('users.access.passwordHint')}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAccessTarget(null)} disabled={accessSaving}>
            {t('users.access.cancel')}
          </Button>
          <Button
            variant="contained"
            onClick={saveAccess}
            disabled={accessSaving}
            startIcon={accessSaving ? <CircularProgress size={16} /> : undefined}
          >
            {t('users.access.save')}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={Boolean(deleteTarget)} onClose={() => (!deleteLoading ? setDeleteTarget(null) : undefined)}>
        <DialogTitle>{t('users.deleteConfirm.title')}</DialogTitle>
        <DialogContent>
          <DialogContentText>{t('users.deleteConfirm.body')}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)} disabled={deleteLoading}>
            {t('users.deleteConfirm.cancel')}
          </Button>
          <Button
            onClick={confirmDelete}
            color="error"
            variant="contained"
            disabled={deleteLoading}
            startIcon={deleteLoading ? <CircularProgress size={16} /> : undefined}
          >
            {t('users.deleteConfirm.confirm')}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

type SendMessageDialogProps = {
  target: MessageTarget | null;
  onClose: () => void;
  onSent: (message: string) => void;
  onError: (message: string) => void;
};

function SendMessageDialog({ target, onClose, onSent, onError }: SendMessageDialogProps) {
  const { t } = useTranslation();
  const apiFetch = useAuthorizedFetch();
  const [message, setMessage] = useState('');
  const [buttons, setButtons] = useState<InlineButtonInput[]>([
    { text: '', url: '', callbackData: '', type: 'url' },
  ]);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    open: boolean;
    message: string;
    severity: 'error' | 'success' | 'info' | 'warning';
  }>({ open: false, message: '', severity: 'error' });

  useEffect(() => {
    setMessage('');
    setButtons([{ text: '', url: '', callbackData: '', type: 'url' }]);
    setAttachment(null);
    setError(null);
    setToast((prev) => ({ ...prev, open: false, message: '' }));
  }, [target?.mode, target && target.mode === 'single' ? target.user.id : target?.filters?.count]);

  const recipientLabel =
    target?.mode === 'single'
      ? t('users.messageDialog.recipientSingle', {
          name: target.user.displayName || target.user.username || `ID ${target.user.telegramId}`,
          id: target.user.id,
        })
      : target
        ? t('users.messageDialog.recipientBroadcast', { count: target.filters.count })
        : '';

  const handleSend = async () => {
    if (!target) return;
    if (!message.trim()) {
      const validation = t('users.messageDialog.validation');
      setError(null);
      setToast({ open: true, message: validation, severity: 'error' });
      return;
    }
    const inlineErrors = validateInlineButtons(buttons);
    if (inlineErrors.length) {
      const error = inlineErrors[0] as InlineButtonValidationError;
      const index = error.index + 1;
      const messageMap: Record<InlineButtonValidationError['code'], string> = {
        missing_text: t('users.messageDialog.validationInlineButtonText', { index }),
        missing_url: t('users.messageDialog.validationInlineButtonUrl', { index }),
        invalid_url: t('users.messageDialog.validationInlineButtonUrlInvalid', { index }),
        missing_callback: t('users.messageDialog.validationInlineButtonCallback', { index }),
        callback_too_long: t('users.messageDialog.validationInlineButtonCallbackLength', { index }),
      };
      const messageText = messageMap[error.code];
      setError(null);
      setToast({ open: true, message: messageText, severity: 'error' });
      return;
    }
    setSending(true);
    setError(null);
    try {
      const inlineButtons = buildInlineKeyboard(buttons);

      let attachmentUrl: string | undefined;
      if (attachment) {
        const formData = new FormData();
        formData.append('file', attachment);
        const uploadRes = await apiFetch(`${API_BASE}/messages/outbound/attachments`, {
          method: 'POST',
          body: formData,
        });
        if (!uploadRes.ok) {
          const text = await uploadRes.text();
          throw new Error(text || `Status ${uploadRes.status}`);
        }
        const uploaded = (await uploadRes.json()) as { url?: string };
        attachmentUrl = uploaded.url;
      }

      const htmlFromMarkdown = marked.parse(message, {
        gfm: true,
        breaks: false,
      });
      const htmlMessage = formatHtmlForTelegram(typeof htmlFromMarkdown === 'string' ? htmlFromMarkdown : '');

      const body: Record<string, unknown> = {
        message: htmlMessage,
        parseMode: 'HTML',
        inlineButtons: inlineButtons.length ? inlineButtons : undefined,
        attachmentUrl,
      };

      let endpoint = '';
      if (target.mode === 'single') {
        endpoint = `${API_BASE}/messages/outbound/users/${target.user.id}`;
      } else {
        endpoint = `${API_BASE}/messages/outbound/broadcast`;
        body.filters = {
          search: target.filters.search,
          language: target.filters.language,
        };
      }

      const response = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const result = await response.json();
      const queued =
        typeof result?.queued === 'number'
          ? result.queued
          : target.mode === 'broadcast'
            ? target.filters.count
            : 1;
      const successMessage =
        target.mode === 'single'
          ? t('users.messageDialog.successSingle')
          : t('users.messageDialog.successBroadcast', { count: queued ?? target.filters.count });
      onSent(successMessage);
      onClose();
    } catch (err) {
      const messageText = (err as Error).message;
      setError(messageText);
      onError(messageText);
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog
      open={Boolean(target)}
      onClose={() => (!sending ? onClose() : undefined)}
      fullWidth
      maxWidth="md"
    >
      <DialogTitle>
        {target?.mode === 'single'
          ? t('users.messageDialog.titleSingle', {
              name: target.user.displayName || target.user.username || `ID ${target.user.telegramId}`,
            })
          : t('users.messageDialog.titleBroadcast')}
      </DialogTitle>
      <DialogContent dividers>
        <Snackbar
          open={toast.open}
          autoHideDuration={4000}
          onClose={() => setToast((prev) => ({ ...prev, open: false }))}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        >
          <Alert
            severity={toast.severity}
            onClose={() => setToast((prev) => ({ ...prev, open: false }))}
            sx={{ width: '100%' }}
          >
            {toast.message}
          </Alert>
        </Snackbar>
        <Stack spacing={2}>
          {recipientLabel ? (
            <Typography variant="body2" color="text.secondary">
              {recipientLabel}
            </Typography>
          ) : null}
          {error ? <Alert severity="error">{error}</Alert> : null}
          <MessageComposer
            message={message}
            onMessageChange={setMessage}
            buttons={buttons}
            onButtonsChange={setButtons}
            attachment={attachment}
            onAttachmentChange={setAttachment}
            labels={{
              messagePlaceholder: t('users.messageDialog.placeholder'),
              markdownHelperText: t('ticketDetail.markdownHint') ?? '',
              inlineButtonsTitle: t('users.messageDialog.inlineButtons'),
              addButton: t('users.messageDialog.addButton'),
              removeButton: t('users.messageDialog.removeButton'),
              buttonTextLabel: t('ticketDetail.buttonText'),
              buttonUrlLabel: t('ticketDetail.buttonUrl'),
              buttonCallbackLabel: t('ticketDetail.buttonCallback'),
              buttonCallbackPlaceholder: t('ticketDetail.buttonCallbackPlaceholder'),
              buttonTypeLabel: t('ticketDetail.buttonType'),
              buttonTypeUrl: t('ticketDetail.buttonTypeUrl'),
              buttonTypeCallback: t('ticketDetail.buttonTypeCallback'),
              attachmentLabel: t('users.messageDialog.attachment'),
              pasteLabel: t('users.messageDialog.pasteAttachment'),
            }}
            callbackPresets={[
              { value: 'menu:detect', label: t('ticketDetail.callbackPresets.menuDetect') },
              { value: 'menu:tickets', label: t('ticketDetail.callbackPresets.menuTickets') },
              { value: 'menu:donate', label: t('ticketDetail.callbackPresets.menuDonate') },
              { value: 'menu:settings', label: t('ticketDetail.callbackPresets.menuSettings') },
              { value: 'menu:back', label: t('ticketDetail.callbackPresets.menuBack') },
            ]}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={sending}>
          {t('users.messageDialog.cancel')}
        </Button>
        <Button
          variant="contained"
          startIcon={sending ? <CircularProgress size={16} /> : <SendIcon />}
          onClick={handleSend}
          disabled={sending}
        >
          {t('users.messageDialog.buttonLabel')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default UsersPage;
