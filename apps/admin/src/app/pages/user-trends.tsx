import { Box, Paper, Stack, Typography } from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@mui/material/styles';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';
import { API_BASE } from '../shared/api';

type UsersStats = {
  total: number;
  deltaPercent: number;
  series: { date: string; count: number }[];
};

function UsersTrendsPage() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const apiFetch = useAuthorizedFetch();
  const [stats, setStats] = useState<UsersStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const language = i18n.language?.startsWith('fa') ? 'fa' : 'en';

  const formatDate = useCallback(
    (value: string | Date) => {
      const date = value instanceof Date ? value : new Date(value);
      const locale =
        language === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US';
      try {
        return new Intl.DateTimeFormat(locale, {
          dateStyle: 'medium',
        }).format(date);
      } catch {
        return date.toLocaleDateString();
      }
    },
    [language]
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      setError(null);
      try {
        const response = await apiFetch(`${API_BASE}/users/stats`);
        if (!response.ok) throw new Error(`Status ${response.status}`);
        const body = await response.json();
        if (active) setStats(body);
      } catch (err) {
        if (active) setError((err as Error).message);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [apiFetch]);

  const series = useMemo(() => {
    if (!stats?.series?.length) return [];
    return [...stats.series].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  }, [stats]);

  const maxCount = useMemo(
    () => (series.length ? Math.max(...series.map((d) => d.count)) || 1 : 1),
    [series]
  );

  return (
    <Stack spacing={2}>
      <Typography variant="h5" className="font-semibold">
        {t('usersTrends.title')}
      </Typography>
      {error ? (
        <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
          <Typography color="error">{error}</Typography>
        </Paper>
      ) : null}
      <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
        <Typography variant="subtitle1" className="font-semibold" gutterBottom>
          {t('usersTrends.dailyRegistrations')}
        </Typography>
        <Box sx={{ minHeight: 280 }}>
          {series.length ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={series} margin={{ top: 10, right: 10, left: 0, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(val) => formatDate(val)}
                  interval={series.length > 12 ? Math.floor(series.length / 12) : 0}
                  minTickGap={12}
                />
                <YAxis allowDecimals={false} />
                <Tooltip
                  formatter={(value: number) => [value, t('usersTrends.dailyRegistrations')]}
                  labelFormatter={(label) => formatDate(label)}
                />
                <Bar
                  dataKey="count"
                  fill={theme.palette.mode === 'dark' ? '#fb923c' : '#0f172a'}
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t('usersTrends.empty')}
            </Typography>
          )}
        </Box>
      </Paper>
    </Stack>
  );
}

export default UsersTrendsPage;
