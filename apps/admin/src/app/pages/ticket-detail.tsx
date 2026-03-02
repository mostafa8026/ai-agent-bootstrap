import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  Paper,
  Snackbar,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { RBAC_PERMISSIONS } from '@app/utils';
import CloseIcon from '@mui/icons-material/Close';
import DoneIcon from '@mui/icons-material/Done';
import SendIcon from '@mui/icons-material/Send';
import BoltIcon from '@mui/icons-material/Bolt';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { formatHtmlForTelegram } from '@app/telegram-html';
import MessageComposer, {
  InlineButtonInput,
  buildInlineKeyboard,
  validateInlineButtons,
  InlineButtonValidationError,
} from '../components/MessageComposer';
import UserAvatarCell from '../components/UserAvatarCell';
import { useAuth } from '../auth/AuthProvider';
import { API_BASE } from '../shared/api';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';

type TicketState = 'open' | 'in_progress' | 'answered' | 'answered_back_by_user' | 'closed';

type TicketMessage = {
  id: number;
  sender: 'user' | 'admin';
  text: string;
  attachmentUrl?: string;
  createdAt: string;
};

type TicketDetail = {
  id: number;
  publicId: string;
  state: TicketState;
  user?: { id: number; telegramId: number; username?: string | null; displayName?: string | null };
  lastMessageAt?: string;
  createdAt?: string;
  updatedAt?: string;
  messages?: TicketMessage[];
};

function TicketDetailPage() {
  const apiFetch = useAuthorizedFetch();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { hasPermission } = useAuth();
  const language = i18n.language?.startsWith('fa') ? 'fa' : 'en';
  const canViewUserDetails = hasPermission(RBAC_PERMISSIONS.UsersManage);
  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    open: boolean;
    message: string;
    severity: 'error' | 'success' | 'info' | 'warning';
  }>({ open: false, message: '', severity: 'error' });
  const [response, setResponse] = useState('');
  const [buttons, setButtons] = useState<InlineButtonInput[]>([
    { text: '', url: '', callbackData: '', type: 'url' },
  ]);
  const [addReplyShortcut, setAddReplyShortcut] = useState(true);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [stateUpdating, setStateUpdating] = useState(false);
  const parseMarkdown = (text: string) => {
    const raw =
      (marked.parse(text, { gfm: true, breaks: true }) as string) ??
      '';
    return DOMPurify.sanitize(formatHtmlForTelegram(raw));
  };

  const formatDate = (value?: string | null) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(language === 'fa' ? 'fa-IR' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  };

  const showToast = (
    message: string,
    severity: 'error' | 'success' | 'info' | 'warning' = 'error'
  ) => {
    setToast({ open: true, message, severity });
  };

  const stateLabel = useMemo(
    () => ({
      open: t('ticketDetail.state.open'),
      in_progress: t('ticketDetail.state.inProgress'),
      answered: t('ticketDetail.state.answered'),
      answered_back_by_user: t('ticketDetail.state.answeredBack'),
      closed: t('ticketDetail.state.closed'),
    }),
    [t]
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!id) return;
      setLoading(true);
      setError(null);
      try {
        const response = await apiFetch(`${API_BASE}/tickets/${id}`);
        if (!response.ok) {
          const text = await response.text();
          throw new Error(text || `Status ${response.status}`);
        }
        const body = (await response.json()) as TicketDetail;
        if (active) setTicket(body);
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
  }, [apiFetch, id]);

  const updateState = async (state: TicketState) => {
    if (!id) return;
    setStateUpdating(true);
    setError(null);
    setInfo(null);
    try {
      const response = await apiFetch(`${API_BASE}/tickets/${id}/state`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state }),
      });
      if (!response.ok) {
        const body = await response.text();
        throw new Error(body || `Status ${response.status}`);
      }
      setTicket((prev) => (prev ? { ...prev, state } : prev));
      setInfo(t('ticketDetail.stateUpdated'));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setStateUpdating(false);
    }
  };

  const closeTicket = async () => {
    if (!id) return;
    setStateUpdating(true);
    setError(null);
    setInfo(null);
    try {
      const response = await apiFetch(`${API_BASE}/tickets/${id}/close`, { method: 'POST' });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }
      setTicket((prev) => (prev ? { ...prev, state: 'closed' } : prev));
      setInfo(t('ticketDetail.stateUpdated'));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setStateUpdating(false);
    }
  };

  const sendResponse = async () => {
    if (!id || !response.trim()) {
      setError(null);
      showToast(t('ticketDetail.validation'));
      return;
    }
    const inlineErrors = validateInlineButtons(buttons);
    if (inlineErrors.length) {
      const error = inlineErrors[0] as InlineButtonValidationError;
      const index = error.index + 1;
      const messageMap: Record<InlineButtonValidationError['code'], string> = {
        missing_text: t('ticketDetail.validationInlineButtonText', { index }),
        missing_url: t('ticketDetail.validationInlineButtonUrl', { index }),
        invalid_url: t('ticketDetail.validationInlineButtonUrlInvalid', { index }),
        missing_callback: t('ticketDetail.validationInlineButtonCallback', { index }),
        callback_too_long: t('ticketDetail.validationInlineButtonCallbackLength', { index }),
      };
      setError(null);
      showToast(messageMap[error.code]);
      return;
    }
    setSending(true);
    setError(null);
    setInfo(null);
    try {
      const inlineButtons = buildInlineKeyboard(buttons);
      const htmlFromMarkdown = marked.parse(response, {
        gfm: true,
        breaks: false,
      });
      const htmlMessage = formatHtmlForTelegram(typeof htmlFromMarkdown === 'string' ? htmlFromMarkdown : '');
      let attachmentUrl: string | undefined;
      if (attachment) {
        const formData = new FormData();
        formData.append('file', attachment);
        const uploadRes = await apiFetch(`${API_BASE}/tickets/${id}/attachments`, {
          method: 'POST',
          body: formData,
        });
        if (!uploadRes.ok) {
          const text = await uploadRes.text();
          throw new Error(text || `Status ${uploadRes.status}`);
        }
        const uploaded = (await uploadRes.json()) as { url: string };
        attachmentUrl = uploaded.url;
      }
      const body = {
        message: htmlMessage,
        parseMode: 'HTML',
        inlineButtons: inlineButtons.length ? inlineButtons : undefined,
        attachmentUrl,
        addReplyShortcut,
      };
      const res = await apiFetch(`${API_BASE}/tickets/${id}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Status ${res.status}`);
      }
      setResponse('');
      setButtons([{ text: '', url: '', callbackData: '', type: 'url' }]);
      setAddReplyShortcut(true);
      setAttachment(null);
      const updated = await res.json();
      setTicket((prev) =>
        prev
          ? {
              ...prev,
              state: updated?.state ?? prev.state,
              messages: [...(prev.messages ?? []), ...(updated?.messages ?? [])],
            }
          : prev
      );
      setInfo(t('ticketDetail.sent'));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  const stateChip = (state: TicketState) => {
    const color: Record<TicketState, 'default' | 'info' | 'success' | 'warning' | 'error'> = {
      open: 'info',
      in_progress: 'warning',
      answered: 'success',
      answered_back_by_user: 'warning',
      closed: 'default',
    };
    return <Chip label={stateLabel[state]} color={color[state]} variant={state === 'closed' ? 'outlined' : 'filled'} />;
  };

  if (!id) {
    return (
      <Typography>
        <Button onClick={() => navigate('/tickets')}>{t('ticketDetail.back')}</Button>
      </Typography>
    );
  }

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="h5" className="font-semibold">
          {t('ticketDetail.title', { id })}
        </Typography>
        <Button variant="text" component={Link} to="/tickets">
          {t('ticketDetail.back')}
        </Button>
      </Stack>
      {error ? <Alert severity="error">{error}</Alert> : null}
      {info ? <Alert severity="success">{info}</Alert> : null}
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
      <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
        {loading ? (
          <Stack alignItems="center" spacing={1}>
            <CircularProgress size={24} />
            <Typography variant="body2" color="text.secondary">
              {t('ticketDetail.loading')}
            </Typography>
          </Stack>
        ) : ticket ? (
          <Stack spacing={2}>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="center" justifyContent="space-between">
              <Stack spacing={0.75}>
                <Stack direction="row" spacing={1} alignItems="center">
                  {stateChip(ticket.state)}
                  <Typography variant="body2" color="text.secondary">
                    {t('ticketDetail.updated', { date: formatDate(ticket.updatedAt || ticket.lastMessageAt) })}
                  </Typography>
                </Stack>
                {ticket.user ? (
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Typography variant="body2" color="text.secondary">
                      {t('ticketDetail.user')}:
                    </Typography>
                    <Box sx={{ minWidth: 0 }}>
                      <UserAvatarCell
                        user={ticket.user}
                        fallbackLabel="—"
                        disableDetailLink={!canViewUserDetails}
                      />
                    </Box>
                  </Stack>
                ) : null}
              </Stack>
              <Stack direction="row" spacing={1}>
                <Button
                  variant="outlined"
                  startIcon={<DoneIcon />}
                  disabled={stateUpdating || ticket.state === 'answered'}
                  onClick={() => updateState('answered')}
                >
                  {t('ticketDetail.markAnswered')}
                </Button>
                <Button
                  variant="outlined"
                  color="warning"
                  startIcon={<BoltIcon />}
                  disabled={stateUpdating || ticket.state === 'in_progress'}
                  onClick={() => updateState('in_progress')}
                >
                  {t('ticketDetail.markInProgress')}
                </Button>
                <Button
                  variant="outlined"
                  color="error"
                  startIcon={<CloseIcon />}
                  disabled={stateUpdating || ticket.state === 'closed'}
                  onClick={closeTicket}
                >
                  {t('ticketDetail.close')}
                </Button>
              </Stack>
            </Stack>
            <Divider />
            <Stack spacing={1.5}>
              {(ticket.messages ?? []).length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  {t('ticketDetail.empty')}
                </Typography>
              ) : (
                ticket.messages?.map((message) => {
                  const isAdmin = message.sender === 'admin';
                  const parsed = parseMarkdown(message.text ?? '');
                  return (
                    <Stack
                      key={message.id}
                      direction="row"
                      justifyContent={isAdmin ? 'flex-end' : 'flex-start'}
                    >
                      <Paper
                        variant="outlined"
                        sx={{
                          p: 1.5,
                          borderRadius: 2,
                          maxWidth: '82%',
                          ml: isAdmin ? 8 : 0,
                          mr: isAdmin ? 0 : 8,
                          backgroundColor: isAdmin ? 'primary.50' : 'background.paper',
                          borderColor: isAdmin ? 'primary.100' : 'divider',
                        }}
                      >
                        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                          <Typography className="font-semibold">
                            {isAdmin ? t('ticketDetail.admin') : t('ticketDetail.user')}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {formatDate(message.createdAt)}
                          </Typography>
                        </Stack>
                        <Typography
                          variant="body2"
                          component="div"
                          sx={{
                            mt: 0.5,
                            '& p': { m: 0 },
                            '& a': {
                              color: 'primary.main',
                              textDecoration: 'underline',
                              wordBreak: 'break-word',
                              '&:hover': { textDecoration: 'none' },
                            },
                            '& blockquote': {
                              borderLeft: theme => (theme.direction === 'rtl' ? 'none' : '3px solid #cbd5e1'),
                              borderRight: theme => (theme.direction === 'rtl' ? '3px solid #cbd5e1' : 'none'),
                              paddingLeft: theme => (theme.direction === 'rtl' ? 0 : theme.spacing(1.5)),
                              paddingRight: theme => (theme.direction === 'rtl' ? theme.spacing(1.5) : 0),
                              margin: theme => `${theme.spacing(0.5)} 0`,
                              color: 'text.secondary',
                            },
                          }}
                          dangerouslySetInnerHTML={{ __html: parsed }}
                        />
                        {message.attachmentUrl ? (
                          <Stack spacing={0.5} sx={{ mt: 0.75 }}>
                            {/\.(png|jpe?g|gif|webp)$/i.test(message.attachmentUrl) ? (
                              <Box
                                component="img"
                                src={message.attachmentUrl}
                                alt={t('ticketDetail.attachment') ?? 'attachment'}
                                sx={{
                                  maxWidth: '100%',
                                  borderRadius: 1,
                                  border: '1px solid',
                                  borderColor: 'divider',
                                }}
                              />
                            ) : null}
                            <Typography variant="body2" color="text.secondary">
                              {t('ticketDetail.attachment')}: <a href={message.attachmentUrl}>{message.attachmentUrl}</a>
                            </Typography>
                          </Stack>
                        ) : null}
                      </Paper>
                    </Stack>
                  );
                })
              )}
            </Stack>
            <Divider />
            <Stack spacing={1}>
              <Typography variant="subtitle1" className="font-semibold">
                {t('ticketDetail.respond')}
              </Typography>
              <MessageComposer
                message={response}
                onMessageChange={setResponse}
                buttons={buttons}
                onButtonsChange={setButtons}
                attachment={attachment}
                onAttachmentChange={setAttachment}
                labels={{
                  messagePlaceholder: t('ticketDetail.message'),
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
                  attachmentLabel: t('ticketDetail.addAttachment'),
                  pasteLabel: t('ticketDetail.pasteAttachment'),
                }}
                callbackPresets={[
                  { value: 'menu:detect', label: t('ticketDetail.callbackPresets.menuDetect') },
                  { value: 'menu:tickets', label: t('ticketDetail.callbackPresets.menuTickets') },
                  { value: 'menu:donate', label: t('ticketDetail.callbackPresets.menuDonate') },
                  { value: 'menu:settings', label: t('ticketDetail.callbackPresets.menuSettings') },
                  { value: 'menu:back', label: t('ticketDetail.callbackPresets.menuBack') },
                ]}
              />
              <Stack direction="row" spacing={1} alignItems="center">
                <FormControlLabel
                  control={
                    <Switch
                      checked={addReplyShortcut}
                      onChange={(event) => setAddReplyShortcut(event.target.checked)}
                      size="small"
                    />
                  }
                  label={t('ticketDetail.addReply')}
                />
                <Box sx={{ flexGrow: 1 }} />
                <Button
                  variant="contained"
                  startIcon={sending ? <CircularProgress size={16} /> : <SendIcon />}
                  onClick={sendResponse}
                  disabled={sending}
                >
                  {t('ticketDetail.send')}
                </Button>
              </Stack>
            </Stack>
          </Stack>
        ) : (
          <Typography>{t('ticketDetail.notFound')}</Typography>
        )}
      </Paper>
    </Stack>
  );
}

export default TicketDetailPage;
