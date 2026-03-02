import { Autocomplete, Avatar, Box, CircularProgress, TextField, Typography } from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';
import { API_BASE } from '../shared/api';

type UserOption = {
  id: number;
  telegramId?: number;
  displayName?: string | null;
  username?: string | null;
  photoUrl?: string | null;
};

type Props = {
  label: string;
  value?: string;
  disabled?: boolean;
  onChange: (id: string) => void;
};

export function UserSelect({ label, value, disabled, onChange }: Props) {
  const { t } = useTranslation();
  const apiFetch = useAuthorizedFetch();
  const [options, setOptions] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  const normalizeUsername = (username?: string | null) => {
    const trimmed = username?.trim();
    if (!trimmed) return null;
    return trimmed.startsWith('@') ? trimmed.slice(1) : trimmed;
  };

  const formatUserLabel = (option: UserOption) => {
    const username = normalizeUsername(option.username);
    const displayName = option.displayName?.trim();
    if (displayName && username) return `${displayName} (@${username} · #${option.id})`;
    if (displayName) return `${displayName} (#${option.id})`;
    if (username) return `@${username} (#${option.id})`;
    return `#${option.id}`;
  };

  const formatUserSecondary = (option: UserOption) => {
    const username = normalizeUsername(option.username);
    return username ? `@${username} · #${option.id}` : `#${option.id}`;
  };

  const formatUserPrimary = (option: UserOption) => {
    const displayName = option.displayName?.trim();
    if (displayName) return displayName;
    const username = normalizeUsername(option.username);
    if (username) return `@${username}`;
    return `#${option.id}`;
  };

  const getInitials = (option: UserOption) => {
    const source =
      option.displayName?.trim() ||
      normalizeUsername(option.username) ||
      String(option.id);
    return source.slice(0, 2).toUpperCase();
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchTerm(inputValue.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [inputValue]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({
          take: '25',
        });
        if (searchTerm) {
          qs.set('search', searchTerm);
        }
        const resp = await apiFetch(`${API_BASE}/users?${qs.toString()}`);
        const body = await resp.json();
        if (!active) return;
        const fetched = Array.isArray(body?.data) ? (body.data as UserOption[]) : [];
        setOptions((prev) => {
          const nextById = new Map<number, UserOption>();
          const selectedId = value ? Number.parseInt(value, 10) : NaN;
          if (Number.isFinite(selectedId)) {
            const selectedFromPrev = prev.find((user) => user.id === selectedId);
            if (selectedFromPrev) {
              nextById.set(selectedFromPrev.id, selectedFromPrev);
            }
          }
          fetched.forEach((user) => {
            nextById.set(user.id, user);
          });
          return Array.from(nextById.values());
        });
      } catch {
        if (active) setOptions([]);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [apiFetch, searchTerm, value]);

  const selected = useMemo(() => {
    if (!value) return null;
    const fromOptions = options.find((u) => String(u.id) === value);
    if (fromOptions) return fromOptions;
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return null;
    }
    return { id: parsed };
  }, [options, value]);

  return (
    <Autocomplete
      size="small"
      className="w-full"
      options={options}
      isOptionEqualToValue={(option, current) => option.id === current.id}
      getOptionLabel={(option) => formatUserLabel(option)}
      renderOption={(props, option) => (
        <li {...props} key={option.id}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0, width: '100%' }}>
            <Avatar
              src={option.photoUrl ?? undefined}
              sx={{ width: 30, height: 30, fontSize: 12 }}
            >
              {getInitials(option)}
            </Avatar>
            <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
              <Typography variant="body2" noWrap>
                {formatUserPrimary(option)}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap>
                {formatUserSecondary(option)}
              </Typography>
            </Box>
          </Box>
        </li>
      )}
      loading={loading}
      loadingText={t('common.loading')}
      noOptionsText={t('common.noResults')}
      autoHighlight
      openOnFocus
      clearOnEscape
      value={selected}
      onChange={(_, option) => onChange(option ? String(option.id) : '')}
      inputValue={inputValue}
      onInputChange={(_, nextInputValue, reason) => {
        if (reason === 'blur') return;
        setInputValue(nextInputValue ?? '');
      }}
      filterOptions={(opts) => opts}
      disabled={disabled}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          InputProps={{
            ...params.InputProps,
            endAdornment: (
              <>
                {loading ? <CircularProgress color="inherit" size={16} /> : null}
                {params.InputProps.endAdornment}
              </>
            ),
          }}
        />
      )}
    />
  );
}

export default UserSelect;
