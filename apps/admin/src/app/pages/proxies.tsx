import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { DataGrid, GridColDef } from '@mui/x-data-grid';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import InsightsRounded from '@mui/icons-material/InsightsRounded';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import { API_BASE } from '../shared/api';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';

type ProxyRow = {
  id: number;
  name: string;
  url: string;
  active: boolean;
  successCount: number;
  failureCount: number;
  successRate: number | null;
  lastSuccessAt?: string | null;
  lastFailureAt?: string | null;
  lastFailureReason?: string | null;
};

type ProxyForm = {
  id?: number;
  name: string;
  url: string;
  active: boolean;
};

const DEFAULT_FORM: ProxyForm = { name: '', url: '', active: true };

function ProxiesPage() {
  const { t, i18n } = useTranslation();
  const apiFetch = useAuthorizedFetch();
  const language = i18n.language?.startsWith('fa') ? 'fa' : 'en';
  const [proxies, setProxies] = useState<ProxyRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<ProxyForm>(DEFAULT_FORM);
  const [qualityProxy, setQualityProxy] = useState<ProxyRow | null>(null);
  const [updatingIds, setUpdatingIds] = useState<Set<number>>(new Set());

  const formatDate = (value?: string | null) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat(language === 'fa' ? 'fa-IR' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  };

  const maskUrl = (value: string) => {
    try {
      const parsed = new URL(value);
      if (parsed.password) {
        parsed.password = '***';
      }
      return parsed.toString();
    } catch {
      return value;
    }
  };

  const setUpdating = (id: number, value: boolean) => {
    setUpdatingIds((prev) => {
      const next = new Set(prev);
      if (value) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  };

  const applyProxyUpdate = (saved: ProxyRow) => {
    setProxies((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
    setQualityProxy((prev) => (prev?.id === saved.id ? saved : prev));
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiFetch(`${API_BASE}/proxies`);
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const body = (await response.json()) as ProxyRow[];
      setProxies(Array.isArray(body) ? body : []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [apiFetch]);

  const openDialog = (proxy?: ProxyRow) => {
    if (proxy) {
      setForm({
        id: proxy.id,
        name: proxy.name ?? '',
        url: proxy.url ?? '',
        active: proxy.active ?? true,
      });
    } else {
      setForm(DEFAULT_FORM);
    }
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setForm(DEFAULT_FORM);
  };

  const saveProxy = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: form.name.trim(),
        url: form.url.trim(),
        active: form.active,
      };
      const isEdit = Boolean(form.id);
      const endpoint = form.id ? `${API_BASE}/proxies/${form.id}` : `${API_BASE}/proxies`;
      const method = isEdit ? 'PATCH' : 'POST';
      const response = await apiFetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const saved = (await response.json()) as ProxyRow;
      if (isEdit) {
        applyProxyUpdate(saved);
      } else {
        setProxies((prev) => [...prev, saved]);
      }
      closeDialog();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (proxy: ProxyRow, next: boolean) => {
    if (updatingIds.has(proxy.id)) return;
    setUpdating(proxy.id, true);
    setError(null);
    try {
      const response = await apiFetch(`${API_BASE}/proxies/${proxy.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: next }),
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const saved = (await response.json()) as ProxyRow;
      applyProxyUpdate(saved);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUpdating(proxy.id, false);
    }
  };

  const resetStats = async (proxy: ProxyRow) => {
    if (updatingIds.has(proxy.id)) return;
    if (!window.confirm(t('proxies.confirmReset'))) {
      return;
    }
    setUpdating(proxy.id, true);
    setError(null);
    try {
      const response = await apiFetch(`${API_BASE}/proxies/${proxy.id}/reset-stats`, {
        method: 'POST',
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const saved = (await response.json()) as ProxyRow;
      applyProxyUpdate(saved);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUpdating(proxy.id, false);
    }
  };

  const deleteProxy = async (proxy: ProxyRow) => {
    if (!window.confirm(t('proxies.confirmDelete'))) {
      return;
    }
    setUpdating(proxy.id, true);
    setError(null);
    try {
      const response = await apiFetch(`${API_BASE}/proxies/${proxy.id}`, { method: 'DELETE' });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      setProxies((prev) => prev.filter((item) => item.id !== proxy.id));
      setQualityProxy((prev) => (prev?.id === proxy.id ? null : prev));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUpdating(proxy.id, false);
    }
  };

  const columns: GridColDef[] = useMemo(
    () => [
      { field: 'name', headerName: t('proxies.columns.name'), flex: 1, minWidth: 160 },
      {
        field: 'url',
        headerName: t('proxies.columns.url'),
        flex: 1.5,
        minWidth: 220,
        renderCell: ({ value }) => (
          <Typography variant="body2" color="text.secondary">
            {maskUrl(value as string)}
          </Typography>
        ),
      },
      {
        field: 'active',
        headerName: t('proxies.columns.status'),
        width: 140,
        renderCell: ({ row }) => (
          <Stack direction="row" spacing={1} alignItems="center">
            <Switch
              size="small"
              checked={row.active}
              disabled={updatingIds.has(row.id)}
              onChange={(e) => toggleActive(row, e.target.checked)}
            />
            <Chip
              size="small"
              label={t(`proxies.status.${row.active ? 'enabled' : 'disabled'}`)}
              color={row.active ? 'success' : 'default'}
              variant={row.active ? 'filled' : 'outlined'}
            />
          </Stack>
        ),
      },
      {
        field: 'successCount',
        headerName: t('proxies.columns.success'),
        width: 120,
        valueFormatter: (value) => String(value ?? 0),
      },
      {
        field: 'failureCount',
        headerName: t('proxies.columns.failure'),
        width: 120,
        valueFormatter: (value) => String(value ?? 0),
      },
      {
        field: 'quality',
        headerName: t('proxies.columns.quality'),
        width: 180,
        sortable: false,
        renderCell: ({ row }) => {
          const rate = typeof row.successRate === 'number' ? row.successRate : null;
          const percent = rate === null ? null : Math.round(rate * 100);
          const color =
            percent === null ? 'default' : percent >= 90 ? 'success' : percent >= 70 ? 'warning' : 'error';
          return (
            <Stack direction="row" spacing={1} alignItems="center">
              <Chip
                size="small"
                label={percent === null ? t('proxies.quality.noData') : `${percent}%`}
                color={color as any}
                variant={percent === null ? 'outlined' : 'filled'}
              />
              <Tooltip title={t('proxies.actions.quality')}>
                <IconButton size="small" onClick={() => setQualityProxy(row)}>
                  <InsightsRounded fontSize="small" />
                </IconButton>
              </Tooltip>
            </Stack>
          );
        },
      },
      {
        field: 'actions',
        headerName: t('proxies.columns.actions'),
        width: 160,
        sortable: false,
        renderCell: ({ row }) => (
          <Stack direction="row" spacing={1}>
            <Tooltip title={t('proxies.actions.edit')}>
              <IconButton size="small" onClick={() => openDialog(row)}>
                <EditIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={t('proxies.actions.reset')}>
              <IconButton
                size="small"
                disabled={updatingIds.has(row.id)}
                onClick={() => resetStats(row)}
              >
                <RestartAltIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={t('proxies.actions.delete')}>
              <IconButton
                size="small"
                color="error"
                disabled={updatingIds.has(row.id)}
                onClick={() => deleteProxy(row)}
              >
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        ),
      },
    ],
    [t, updatingIds],
  );

  const canSave = form.name.trim().length >= 2 && form.url.trim().length >= 3;

  return (
    <Stack spacing={2} sx={{ flex: 1, minHeight: 0 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="h5" className="font-semibold">
          {t('proxies.title')}
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => openDialog()}>
          {t('proxies.add')}
        </Button>
      </Stack>
      {error ? <Alert severity="error">{error}</Alert> : null}
      <Paper
        className="panel"
        elevation={0}
        sx={{ p: 2, borderRadius: 2, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
      >
        <div style={{ flex: 1, minHeight: 0, width: '100%' }}>
          <DataGrid
            rows={proxies}
            columns={columns}
            loading={loading}
            pageSizeOptions={[10, 25, 50]}
            disableRowSelectionOnClick
            sx={{ height: '100%' }}
          />
        </div>
      </Paper>

      <Dialog open={dialogOpen} onClose={closeDialog} fullWidth maxWidth="sm">
        <DialogTitle>{form.id ? t('proxies.edit') : t('proxies.add')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              label={t('proxies.fields.name')}
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              fullWidth
            />
            <TextField
              label={t('proxies.fields.url')}
              value={form.url}
              onChange={(e) => setForm((prev) => ({ ...prev, url: e.target.value }))}
              fullWidth
            />
            <Stack direction="row" alignItems="center" spacing={1}>
              <Switch
                checked={form.active}
                onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))}
              />
              <Typography>{t('proxies.fields.active')}</Typography>
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog}>{t('common.actions.cancel')}</Button>
          <Button onClick={saveProxy} disabled={!canSave || saving} variant="contained">
            {saving ? t('common.actions.working') : t('common.actions.save')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(qualityProxy)} onClose={() => setQualityProxy(null)} fullWidth maxWidth="sm">
        <DialogTitle>{t('proxies.quality.dialogTitle')}</DialogTitle>
        <DialogContent>
          {qualityProxy ? (
            <Stack spacing={1.5} sx={{ mt: 1 }}>
              <Typography className="font-semibold">{qualityProxy.name}</Typography>
              <Typography variant="body2" color="text.secondary">
                {maskUrl(qualityProxy.url)}
              </Typography>
              <Stack direction="row" spacing={2} alignItems="center">
                <Chip size="small" label={`${t('proxies.columns.success')}: ${qualityProxy.successCount ?? 0}`} />
                <Chip size="small" label={`${t('proxies.columns.failure')}: ${qualityProxy.failureCount ?? 0}`} />
              </Stack>
              <Typography variant="body2">
                {t('proxies.quality.successRate')}{' '}
                {qualityProxy.successRate === null
                  ? t('proxies.quality.noData')
                  : `${Math.round(qualityProxy.successRate * 100)}%`}
              </Typography>
              <Typography variant="body2">
                {t('proxies.quality.lastSuccess')}: {formatDate(qualityProxy.lastSuccessAt)}
              </Typography>
              <Typography variant="body2">
                {t('proxies.quality.lastFailure')}: {formatDate(qualityProxy.lastFailureAt)}
              </Typography>
              <Typography variant="body2">
                {t('proxies.quality.lastError')}: {qualityProxy.lastFailureReason || '—'}
              </Typography>
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setQualityProxy(null)}>{t('common.actions.confirm')}</Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

export default ProxiesPage;
