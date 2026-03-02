import { Alert, Box, Button, FormControlLabel, Paper, Stack, Switch, TextField, Typography } from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';
import { API_BASE } from '../shared/api';

type DonationOption = {
  id?: number;
  title: Record<string, string>;
  amountToman: number;
  amountUsd: number;
  sortOrder: number;
  active: boolean;
};

function DonationsPage() {
  const { t, i18n } = useTranslation();
  const apiFetch = useAuthorizedFetch();
  const language = i18n.language?.startsWith('fa') ? 'fa' : 'en';
  const [options, setOptions] = useState<DonationOption[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsSaving, setOptionsSaving] = useState(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [optionsInfo, setOptionsInfo] = useState<string | null>(null);

  const normalizeOptionsResponse = useCallback((raw: any[]): DonationOption[] => {
    const normalized: DonationOption[] = (raw ?? []).map((opt: any) => ({
      id: opt.id,
      title: opt.title ?? {},
      amountToman: Number(opt.amountToman ?? 0),
      amountUsd: Number(opt.amountUsd ?? 0),
      sortOrder: Number(opt.sortOrder ?? 0),
      active: opt.active ?? true,
    }));
    normalized.sort(
      (a, b) =>
        (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
        (a.id ?? 0) - (b.id ?? 0)
    );
    return normalized;
  }, []);

  const loadOptions = useCallback(async () => {
    setOptionsLoading(true);
    setOptionsError(null);
    setOptionsInfo(null);
    try {
      const response = await apiFetch(`${API_BASE}/donations/options`);
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const body = await response.json();
      setOptions(normalizeOptionsResponse(body ?? []));
    } catch (err) {
      setOptions([]);
      setOptionsError((err as Error).message);
    } finally {
      setOptionsLoading(false);
    }
  }, [apiFetch, normalizeOptionsResponse]);

  useEffect(() => {
    void loadOptions();
  }, [loadOptions]);

  const updateOptionField = useCallback(
    <K extends keyof DonationOption>(
      index: number,
      field: K,
      value: DonationOption[K],
    ) => {
      setOptions((prev) => {
        const next = [...prev];
        next[index] = { ...next[index], [field]: value };
        return next;
      });
    },
    []
  );

  const updateOptionTitle = useCallback(
    (index: number, lang: string, value: string) => {
      setOptions((prev) => {
        const next = [...prev];
        const current = next[index] ?? {
          title: {},
          amountToman: 0,
          amountUsd: 0,
          sortOrder: index,
          active: true,
        };
        next[index] = {
          ...current,
          title: { ...(current.title ?? {}), [lang]: value },
        };
        return next;
      });
    },
    []
  );

  const handleAddOption = useCallback(() => {
    setOptions((prev) => [
      ...prev,
      {
        title: { [language]: '' },
        amountToman: 0,
        amountUsd: 0,
        sortOrder: prev.length,
        active: true,
      },
    ]);
  }, [language]);

  const handleRemoveOption = useCallback((index: number) => {
    setOptions((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  const handleSaveOptions = useCallback(async () => {
    setOptionsSaving(true);
    setOptionsError(null);
    setOptionsInfo(null);
    try {
      const payload = options.map((opt, idx) => {
        const title: Record<string, string> = {};
        Object.entries(opt.title ?? {}).forEach(([key, value]) => {
          if (typeof value === 'string' && value.trim()) {
            title[key] = value.trim();
          }
        });
        if (!Object.keys(title).length) {
          throw new Error(t('donations.options.validation.title'));
        }
        return {
          id: opt.id,
          title,
          amountToman: Number(opt.amountToman) || 0,
          amountUsd: Number(opt.amountUsd) || 0,
          sortOrder: Number.isFinite(Number(opt.sortOrder))
            ? Number(opt.sortOrder)
            : idx,
          active: Boolean(opt.active),
        };
      });
      const response = await apiFetch(`${API_BASE}/donations/options`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ options: payload }),
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const body = await response.json();
      setOptions(normalizeOptionsResponse(body ?? []));
      setOptionsInfo(t('donations.options.saved'));
    } catch (err) {
      setOptionsError((err as Error).message);
    } finally {
      setOptionsSaving(false);
    }
  }, [apiFetch, normalizeOptionsResponse, options, t]);

  return (
    <Stack spacing={2} sx={{ flex: 1, minHeight: 0 }}>
      <Typography variant="h5" className="font-semibold">
        {t('donations.title')}
      </Typography>

      <Paper
        className="panel"
        elevation={0}
        sx={{ p: 2, borderRadius: 2 }}
      >
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={2}
          justifyContent="space-between"
          alignItems={{ md: 'center' }}
          sx={{ mb: 1 }}
        >
          <Stack spacing={0.5}>
            <Typography variant="h6" className="font-semibold">
              {t('donations.options.title')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('donations.options.subtitle')}
            </Typography>
          </Stack>
          <Stack direction="row" spacing={1} alignItems="center">
            <Button
              variant="outlined"
              onClick={handleAddOption}
              disabled={optionsSaving}
            >
              {t('donations.options.add')}
            </Button>
            <Button
              variant="contained"
              onClick={() => void handleSaveOptions()}
              disabled={optionsSaving || optionsLoading || !options.length}
            >
              {optionsSaving
                ? t('donations.options.saving')
                : t('donations.options.save')}
            </Button>
          </Stack>
        </Stack>
        {optionsError ? (
          <Alert severity="error" sx={{ mb: 1 }}>
            {optionsError}
          </Alert>
        ) : null}
        {optionsInfo ? (
          <Alert severity="success" sx={{ mb: 1 }}>
            {optionsInfo}
          </Alert>
        ) : null}
        {optionsLoading ? (
          <Typography variant="body2" color="text.secondary">
            {t('donations.loading')}
          </Typography>
        ) : null}
        {!optionsLoading && !options.length ? (
          <Typography variant="body2" color="text.secondary">
            {t('donations.options.empty')}
          </Typography>
        ) : null}
        <Stack spacing={2} sx={{ mt: 2 }}>
          {options.map((opt, index) => (
            <Box
              key={opt.id ?? `opt-${index}`}
              className="card-row"
              sx={{ borderRadius: 1.5 }}
            >
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ sm: 'center' }}
                spacing={1}
                sx={{ mb: 1 }}
              >
                <Typography className="font-medium">
                  {t('donations.options.optionLabel', { index: index + 1 })}
                </Typography>
                <Stack direction="row" spacing={1} alignItems="center">
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={Boolean(opt.active)}
                        onChange={(e) =>
                          updateOptionField(index, 'active', e.target.checked)
                        }
                      />
                    }
                    label={t('donations.options.active')}
                  />
                  <Button
                    color="error"
                    onClick={() => handleRemoveOption(index)}
                    disabled={optionsSaving}
                  >
                    {t('donations.options.remove')}
                  </Button>
                </Stack>
              </Stack>
              <Stack spacing={1.5}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  <TextField
                    size="small"
                    label={t('donations.options.titleFa')}
                    value={opt.title?.fa ?? ''}
                    onChange={(e) =>
                      updateOptionTitle(index, 'fa', e.target.value)
                    }
                    fullWidth
                    disabled={optionsSaving}
                  />
                  <TextField
                    size="small"
                    label={t('donations.options.titleEn')}
                    value={opt.title?.en ?? ''}
                    onChange={(e) =>
                      updateOptionTitle(index, 'en', e.target.value)
                    }
                    fullWidth
                    disabled={optionsSaving}
                  />
                  <TextField
                    size="small"
                    label={t('donations.options.titleAr')}
                    value={opt.title?.ar ?? ''}
                    onChange={(e) =>
                      updateOptionTitle(index, 'ar', e.target.value)
                    }
                    fullWidth
                    disabled={optionsSaving}
                  />
                </Stack>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  <TextField
                    size="small"
                    type="number"
                    label={t('donations.options.amountToman')}
                    value={opt.amountToman}
                    onChange={(e) =>
                      updateOptionField(
                        index,
                        'amountToman',
                        Number(e.target.value)
                      )
                    }
                    fullWidth
                    disabled={optionsSaving}
                  />
                  <TextField
                    size="small"
                    type="number"
                    label={t('donations.options.amountUsd')}
                    value={opt.amountUsd}
                    onChange={(e) =>
                      updateOptionField(
                        index,
                        'amountUsd',
                        Number(e.target.value)
                      )
                    }
                    fullWidth
                    disabled={optionsSaving}
                  />
                  <TextField
                    size="small"
                    type="number"
                    label={t('donations.options.sortOrder')}
                    value={opt.sortOrder}
                    onChange={(e) =>
                      updateOptionField(
                        index,
                        'sortOrder',
                        Number(e.target.value)
                      )
                    }
                    fullWidth
                    disabled={optionsSaving}
                  />
                </Stack>
              </Stack>
            </Box>
          ))}
        </Stack>
      </Paper>
    </Stack>
  );
}

export default DonationsPage;
