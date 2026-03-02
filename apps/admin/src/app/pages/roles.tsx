import {
  Alert,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  IconButton,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { RBAC_PERMISSIONS, type RbacPermission } from '@app/utils';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import AddIcon from '@mui/icons-material/Add';
import { API_BASE } from '../shared/api';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';

type Role = {
  id: number;
  key: string;
  name: string;
  description?: string | null;
  permissions: RbacPermission[];
};

type RoleForm = {
  id?: number;
  key: string;
  name: string;
  description?: string;
  permissions: RbacPermission[];
};

function RolesPage() {
  const { t } = useTranslation();
  const apiFetch = useAuthorizedFetch();
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<RoleForm>({ key: '', name: '', description: '', permissions: [] });
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);


  const permissionList = useMemo(() => Object.values(RBAC_PERMISSIONS), []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await apiFetch(`${API_BASE}/roles`);
        if (!response.ok) {
          const text = await response.text();
          throw new Error(text || `Status ${response.status}`);
        }
        const body = (await response.json()) as Role[];
        if (active) {
          setRoles(body ?? []);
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
  }, [apiFetch]);

  const openDialog = (role?: Role) => {
    setDialogError(null);
    if (role) {
      setForm({
        id: role.id,
        key: role.key,
        name: role.name,
        description: role.description ?? '',
        permissions: role.permissions ?? [],
      });
    } else {
      setForm({
        id: undefined,
        key: '',
        name: '',
        description: '',
        permissions: [],
      });
    }
    setDialogOpen(true);
  };

  const saveRole = async () => {
    setSaving(true);
    setDialogError(null);
    try {
      const key = form.id ? form.key.trim() : form.key.trim() || undefined;
      const payload = {
        key,
        name: form.name.trim(),
        description: form.description?.trim() || null,
        permissions: form.permissions,
      };
      const endpoint = form.id ? `${API_BASE}/roles/${form.id}` : `${API_BASE}/roles`;
      const method = form.id ? 'PATCH' : 'POST';
      const response = await apiFetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const saved = (await response.json()) as Role;
      setRoles((prev) => {
        if (form.id) {
          return prev.map((role) => (role.id === form.id ? saved : role));
        }
        return [...prev, saved];
      });
      setDialogOpen(false);
    } catch (err) {
      setDialogError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const deleteRole = async (id: number) => {
    try {
      const response = await apiFetch(`${API_BASE}/roles/${id}`, { method: 'DELETE' });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      setRoles((prev) => prev.filter((role) => role.id !== id));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const togglePermission = (permission: RbacPermission) => {
    setForm((prev) => {
      const exists = prev.permissions.includes(permission);
      return {
        ...prev,
        permissions: exists
          ? prev.permissions.filter((perm) => perm !== permission)
          : [...prev.permissions, permission],
      };
    });
  };

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }}>
        <Typography variant="h5" className="font-semibold">
          {t('roles.title')}
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => openDialog()}>
          {t('roles.add')}
        </Button>
      </Stack>
      {error ? <Alert severity="error">{error}</Alert> : null}
      <Grid container spacing={2}>
        {roles.map((role) => (
          <Grid size={{ xs: 12, md: 6 }} key={role.id}>
            <Paper elevation={0} sx={{ p: 2, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
              <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                <Stack spacing={0.5}>
                  <Typography variant="h6">{role.name}</Typography>
                  {role.description ? (
                    <Typography variant="body2" color="text.secondary">
                      {role.description}
                    </Typography>
                  ) : null}
                </Stack>
                <Stack direction="row" spacing={1}>
                  <Tooltip title={t('roles.edit')}>
                    <IconButton onClick={() => openDialog(role)} size="small">
                      <EditIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={t('roles.delete')}>
                    <IconButton onClick={() => deleteRole(role.id)} size="small" color="error">
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </Stack>
              </Stack>
              <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
                {(role.permissions ?? []).map((permission) => (
                  <Chip
                    key={permission}
                    label={t(`permissions.${permission}` as const, { defaultValue: permission })}
                    size="small"
                  />
                ))}
              </Stack>
            </Paper>
          </Grid>
        ))}
      </Grid>

      <Dialog open={dialogOpen} onClose={() => (!saving ? setDialogOpen(false) : undefined)} fullWidth maxWidth="sm">
        <DialogTitle>{form.id ? t('roles.edit') : t('roles.add')}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {dialogError ? <Alert severity="error">{dialogError}</Alert> : null}
            <TextField
              label={t('roles.fields.name')}
              value={form.name}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  name: e.target.value,
                }))
              }
              size="small"
              fullWidth
            />
            <TextField
              label={t('roles.fields.description')}
              value={form.description ?? ''}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              size="small"
              fullWidth
              multiline
              minRows={2}
            />
            <Stack spacing={1}>
              <Typography variant="subtitle2">{t('roles.fields.permissions')}</Typography>
              <Stack spacing={0.5}>
                {permissionList.map((permission) => (
                  <FormControlLabel
                    key={permission}
                    control={
                      <Checkbox
                        checked={form.permissions.includes(permission as RbacPermission)}
                        onChange={() => togglePermission(permission as RbacPermission)}
                      />
                    }
                    label={t(`permissions.${permission}` as const, { defaultValue: permission })}
                  />
                ))}
              </Stack>
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)} disabled={saving}>
            {t('users.access.cancel')}
          </Button>
          <Button onClick={saveRole} variant="contained" disabled={saving}>
            {form.id ? t('roles.save') : t('roles.create')}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

export default RolesPage;
