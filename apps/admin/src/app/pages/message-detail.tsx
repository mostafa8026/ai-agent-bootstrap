import {
  Alert,
  Box,
  Button,
  Chip,
  Link as MuiLink,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import UserAvatarCell from '../components/UserAvatarCell';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';
import { API_BASE } from '../shared/api';

type OutboundState = 'init' | 'ready' | 'in_progress' | 'sent' | 'error';

type InlineButton = {
  text: string;
  url?: string;
  callbackData?: string;
};

type OutboundDetail = {
  id: number;
  ticketId?: number;
  ticketPublicId?: string;
  ticketMessageId?: number;
  userId?: number;
  user?: {
    id: number;
    telegramId: number;
    username?: string | null;
    displayName?: string | null;
  };
  chatId: number;
  state: OutboundState;
  payload?: {
    text?: string;
    parseMode?: 'Markdown' | 'MarkdownV2' | 'HTML';
    inlineKeyboard?: InlineButton[][];
    attachmentUrl?: string;
  };
  telegramMessageId?: number;
  errorReason?: string;
  sentAt?: string;
  createdAt?: string;
  updatedAt?: string;
};

function MessageDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const apiFetch = useAuthorizedFetch();
  const language = i18n.language?.startsWith('fa') ? 'fa' : 'en';
  const [message, setMessage] = useState<OutboundDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const formatDate = useCallback(
    (value?: string | null) => {
      if (!value) return '—';
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return '—';
      return new Intl.DateTimeFormat(language === 'fa' ? 'fa-IR' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date);
    },
    [language]
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!id) return;
      const messageId = Number(id);
      if (!Number.isInteger(messageId) || messageId <= 0) {
        setLoading(false);
        setError(t('messages.detail.invalidId'));
        setMessage(null);
        return;
      }
      setLoading(true);
      setError(null);
      setMessage(null);
      try {
        const response = await apiFetch(`${API_BASE}/messages/outbound/${messageId}`);
        if (response.status === 404) {
          throw new Error(t('messages.detail.notFound'));
        }
        if (!response.ok) {
          const text = await response.text();
          throw new Error(text || `Status ${response.status}`);
        }
        const body = (await response.json()) as OutboundDetail;
        if (active) {
          setMessage(body ?? null);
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
  }, [apiFetch, id, t]);

  const payloadJson = useMemo(
    () => JSON.stringify(message?.payload?.inlineKeyboard ?? [], null, 2),
    [message?.payload?.inlineKeyboard]
  );
  const detailJson = useMemo(() => JSON.stringify(message ?? {}, null, 2), [message]);
  const stateColor: Record<OutboundState, 'default' | 'info' | 'warning' | 'success' | 'error'> = {
    init: 'default',
    ready: 'info',
    in_progress: 'warning',
    sent: 'success',
    error: 'error',
  };

  return (
    <Stack spacing={2}>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', md: 'center' }}
        spacing={2}
      >
        <Typography variant="h5" className="font-semibold">
          {t('messages.detail.title', { id: message?.id ?? id ?? '—' })}
        </Typography>
        <Button component={Link} to="/messages" variant="outlined">
          {t('messages.actions.back')}
        </Button>
      </Stack>

      {error ? <Alert severity="error">{error}</Alert> : null}

      {loading ? (
        <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
          <Typography>{t('messages.detail.loading')}</Typography>
        </Paper>
      ) : null}

      {!loading && !error && !message ? (
        <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
          <Typography>{t('messages.detail.notFound')}</Typography>
        </Paper>
      ) : null}

      {!loading && !error && message ? (
        <>
          <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
            <Stack spacing={1.25}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="subtitle1" className="font-semibold">
                  {t('messages.detail.delivery')}
                </Typography>
                <Chip
                  size="small"
                  label={t(`messages.state.${message.state}`)}
                  color={stateColor[message.state]}
                />
              </Stack>
              <Typography variant="body2">
                {t('messages.detail.chatId')}: <span className="font-medium">{message.chatId}</span>
              </Typography>
              <Typography variant="body2">
                {t('messages.columns.created')}: {formatDate(message.createdAt)}
              </Typography>
              <Typography variant="body2">
                {t('messages.columns.updated')}: {formatDate(message.updatedAt)}
              </Typography>
              <Typography variant="body2">
                {t('messages.detail.sentAt')}: {formatDate(message.sentAt)}
              </Typography>
              <Typography variant="body2">
                {t('messages.detail.telegramMessageId')}:{' '}
                <span className="font-medium">{message.telegramMessageId ?? '—'}</span>
              </Typography>
              <Typography variant="body2">
                {t('messages.columns.error')}: {message.errorReason || '—'}
              </Typography>
            </Stack>
          </Paper>

          <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
            <Stack spacing={1.5}>
              <Typography variant="subtitle1" className="font-semibold">
                {t('messages.detail.recipient')}
              </Typography>
              <Typography variant="body2">
                {t('messages.columns.ticket')}:{' '}
                {message.ticketPublicId ? (
                  <MuiLink component={Link} to={`/tickets/${message.ticketPublicId}`} underline="hover">
                    {message.ticketPublicId}
                  </MuiLink>
                ) : message.ticketId ? (
                  `#${message.ticketId}`
                ) : (
                  '—'
                )}
              </Typography>
              <Typography variant="body2">
                {t('messages.detail.ticketMessageId')}:{' '}
                <span className="font-medium">{message.ticketMessageId ?? '—'}</span>
              </Typography>
              <Typography variant="body2">
                {t('messages.filters.user')}:{' '}
                <span className="font-medium">{message.userId ?? '—'}</span>
              </Typography>
              {message.user ? (
                <UserAvatarCell user={message.user} fallbackLabel="—" />
              ) : (
                <Typography variant="body2" color="text.secondary">
                  —
                </Typography>
              )}
            </Stack>
          </Paper>

          <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
            <Stack spacing={1.5}>
              <Typography variant="subtitle1" className="font-semibold">
                {t('messages.detail.payload')}
              </Typography>
              <Typography variant="body2">
                {t('messages.detail.parseMode')}:{' '}
                <span className="font-medium">{message.payload?.parseMode ?? 'HTML'}</span>
              </Typography>
              <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>
                {t('messages.detail.attachment')}:{' '}
                {message.payload?.attachmentUrl ? (
                  <MuiLink href={message.payload.attachmentUrl} target="_blank" rel="noreferrer">
                    {message.payload.attachmentUrl}
                  </MuiLink>
                ) : (
                  '—'
                )}
              </Typography>

              <Stack spacing={0.75}>
                <Typography variant="body2" className="font-semibold">
                  {t('messages.detail.messageText')}
                </Typography>
                <Paper variant="outlined" sx={{ p: 1.5 }}>
                  <Typography
                    variant="body2"
                    sx={{
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    }}
                  >
                    {message.payload?.text || '—'}
                  </Typography>
                </Paper>
              </Stack>

              <Stack spacing={0.75}>
                <Typography variant="body2" className="font-semibold">
                  {t('messages.detail.inlineKeyboard')}
                </Typography>
                <Paper variant="outlined" sx={{ p: 1.5 }}>
                  <Box
                    component="pre"
                    sx={{
                      m: 0,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                      fontSize: 13,
                    }}
                  >
                    {payloadJson}
                  </Box>
                </Paper>
              </Stack>

              <Stack spacing={0.75}>
                <Typography variant="body2" className="font-semibold">
                  {t('messages.detail.raw')}
                </Typography>
                <Paper variant="outlined" sx={{ p: 1.5 }}>
                  <Box
                    component="pre"
                    sx={{
                      m: 0,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                      fontSize: 13,
                    }}
                  >
                    {detailJson}
                  </Box>
                </Paper>
              </Stack>
            </Stack>
          </Paper>
        </>
      ) : null}
    </Stack>
  );
}

export default MessageDetailPage;
