import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';
import { API_BASE } from '../shared/api';

type SlowQueryItem = {
  id: string;
  dbId: number | null;
  userId: number | null;
  queryId: string | null;
  query: string;
  calls: number;
  rows: number;
  totalTimeMs: number;
  avgTimeMs: number;
  minTimeMs: number | null;
  maxTimeMs: number | null;
};

type SlowQueryListResponse = {
  enabled: boolean;
  refreshedAt: string;
  message: string | null;
  items: SlowQueryItem[];
};

type SlowQueryExecutionPlan = {
  query: string;
  planText: string;
  generatedAt: string;
};

const numberFormatter = new Intl.NumberFormat();

function formatMs(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0 ms';
  if (value >= 1000) {
    return `${Math.round(value)} ms`;
  }
  if (value >= 100) {
    return `${Math.round(value * 10) / 10} ms`;
  }
  return `${Math.round(value * 100) / 100} ms`;
}

function formatCount(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0';
  return numberFormatter.format(Math.round(value));
}

function supportsExecutionPlan(query: string): boolean {
  const normalized = String(query ?? '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .trim();
  const match = normalized.match(/^\s*(?:\(+\s*)*([a-zA-Z]+)/);
  if (!match?.[1]) return false;
  const keyword = match[1].toLowerCase();
  return ['select', 'with', 'insert', 'update', 'delete'].includes(keyword);
}

function DevopsSlowQueriesPage() {
  const { t } = useTranslation();
  const apiFetch = useAuthorizedFetch();
  const [data, setData] = useState<SlowQueryListResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [planOpen, setPlanOpen] = useState(false);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [activeQuery, setActiveQuery] = useState<SlowQueryItem | null>(null);
  const [plan, setPlan] = useState<SlowQueryExecutionPlan | null>(null);

  const loadSlowQueries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiFetch(`${API_BASE}/devops/db/slow-queries?limit=30`);
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      const body = (await response.json()) as SlowQueryListResponse;
      setData(body ?? null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadSlowQueries();
  }, [loadSlowQueries]);

  const handleShowPlan = useCallback(
    async (item: SlowQueryItem) => {
      setPlanOpen(true);
      setPlanLoading(true);
      setPlanError(null);
      setActiveQuery(item);
      setPlan(null);
      try {
        const response = await apiFetch(`${API_BASE}/devops/db/slow-queries/plan`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ query: item.query }),
        });
        if (!response.ok) {
          const text = await response.text();
          throw new Error(text || `Status ${response.status}`);
        }
        const body = (await response.json()) as SlowQueryExecutionPlan;
        setPlan(body ?? null);
      } catch (err) {
        setPlanError((err as Error).message);
      } finally {
        setPlanLoading(false);
      }
    },
    [apiFetch],
  );

  const refreshedAt = useMemo(() => {
    if (!data?.refreshedAt) return null;
    const parsed = new Date(data.refreshedAt);
    if (Number.isNaN(parsed.getTime())) return data.refreshedAt;
    return parsed.toLocaleString();
  }, [data?.refreshedAt]);

  const planGeneratedAt = useMemo(() => {
    if (!plan?.generatedAt) return null;
    const parsed = new Date(plan.generatedAt);
    if (Number.isNaN(parsed.getTime())) return plan.generatedAt;
    return parsed.toLocaleString();
  }, [plan?.generatedAt]);

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5" fontWeight={700}>
          {t('devops.slowQueries.title')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t('devops.slowQueries.subtitle')}
        </Typography>
      </Box>

      {error ? <Alert severity="error">{error}</Alert> : null}

      <Paper variant="outlined" sx={{ p: 3 }}>
        <Stack spacing={2}>
          <Stack direction="row" alignItems="center" justifyContent="space-between">
            <Typography variant="h6">{t('devops.slowQueries.listTitle')}</Typography>
            <Button variant="outlined" onClick={() => void loadSlowQueries()} disabled={loading}>
              {loading ? t('devops.slowQueries.loading') : t('devops.slowQueries.refresh')}
            </Button>
          </Stack>

          {data && !data.enabled ? (
            <Alert severity="warning">
              {data?.message || t('devops.slowQueries.extensionDisabled')}
            </Alert>
          ) : null}

          {data?.enabled && data.items.length > 0 ? (
            <TableContainer sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t('devops.slowQueries.columns.query')}</TableCell>
                    <TableCell align="right">{t('devops.slowQueries.columns.calls')}</TableCell>
                    <TableCell align="right">
                      {t('devops.slowQueries.columns.averageTime')}
                    </TableCell>
                    <TableCell align="right">
                      {t('devops.slowQueries.columns.totalTime')}
                    </TableCell>
                    <TableCell align="right">{t('devops.slowQueries.columns.actions')}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.items.map((item) => (
                    <TableRow key={item.id} hover>
                      <TableCell sx={{ maxWidth: 700 }}>
                        <Typography
                          variant="body2"
                          sx={{
                            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-word',
                            display: '-webkit-box',
                            WebkitLineClamp: 4,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}
                        >
                          {item.query}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">{formatCount(item.calls)}</TableCell>
                      <TableCell align="right">{formatMs(item.avgTimeMs)}</TableCell>
                      <TableCell align="right">{formatMs(item.totalTimeMs)}</TableCell>
                      <TableCell align="right">
                        {supportsExecutionPlan(item.query) ? (
                          <Button size="small" onClick={() => void handleShowPlan(item)}>
                            {t('devops.slowQueries.showPlan')}
                          </Button>
                        ) : (
                          <Typography variant="caption" color="text.secondary">
                            {t('devops.slowQueries.planUnsupported')}
                          </Typography>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : null}

          {data?.enabled && !data.items.length && !loading ? (
            <Typography variant="body2" color="text.secondary">
              {t('devops.slowQueries.empty')}
            </Typography>
          ) : null}

          {loading && !data ? (
            <Stack direction="row" spacing={1} alignItems="center">
              <CircularProgress size={18} />
              <Typography variant="body2" color="text.secondary">
                {t('devops.slowQueries.loading')}
              </Typography>
            </Stack>
          ) : null}

          {refreshedAt ? (
            <Typography variant="caption" color="text.secondary">
              {t('devops.slowQueries.updatedAt', { value: refreshedAt })}
            </Typography>
          ) : null}
        </Stack>
      </Paper>

      <Dialog
        open={planOpen}
        onClose={() => setPlanOpen(false)}
        fullWidth
        maxWidth="lg"
      >
        <DialogTitle>{t('devops.slowQueries.planTitle')}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            {activeQuery?.query ? (
              <Box
                sx={{
                  p: 1.5,
                  borderRadius: 1,
                  border: 1,
                  borderColor: 'divider',
                  backgroundColor: 'action.hover',
                }}
              >
                <Typography
                  variant="body2"
                  sx={{
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {activeQuery.query}
                </Typography>
              </Box>
            ) : null}

            {planLoading ? (
              <Stack direction="row" spacing={1} alignItems="center">
                <CircularProgress size={18} />
                <Typography variant="body2" color="text.secondary">
                  {t('devops.slowQueries.planLoading')}
                </Typography>
              </Stack>
            ) : null}

            {planError ? <Alert severity="error">{planError}</Alert> : null}

            {!planLoading && !planError && plan ? (
              <Box
                sx={{
                  p: 1.5,
                  borderRadius: 1,
                  border: 1,
                  borderColor: 'divider',
                  maxHeight: '60vh',
                  overflow: 'auto',
                }}
              >
                <Typography
                  component="pre"
                  variant="body2"
                  sx={{
                    m: 0,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {plan.planText}
                </Typography>
              </Box>
            ) : null}

            {planGeneratedAt ? (
              <Typography variant="caption" color="text.secondary">
                {t('devops.slowQueries.planGeneratedAt', { value: planGeneratedAt })}
              </Typography>
            ) : null}
          </Stack>
        </DialogContent>
      </Dialog>
    </Stack>
  );
}

export default DevopsSlowQueriesPage;
