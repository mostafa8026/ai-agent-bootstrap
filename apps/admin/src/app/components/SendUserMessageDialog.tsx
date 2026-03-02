import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material';
import SendIcon from '@mui/icons-material/Send';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { marked } from 'marked';
import { formatHtmlForTelegram } from '@app/telegram-html';
import MessageComposer, {
  InlineButtonInput,
  buildInlineKeyboard,
  validateInlineButtons,
  InlineButtonValidationError,
} from './MessageComposer';
import { API_BASE } from '../shared/api';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';

export type SendUserMessageTarget = {
  id: number;
  telegramId: number;
  username?: string | null;
  displayName?: string | null;
};

type SendUserMessageDialogProps = {
  open: boolean;
  user: SendUserMessageTarget | null;
  onClose: () => void;
  onSent?: (message: string) => void;
  onError?: (message: string) => void;
};

function SendUserMessageDialog({
  open,
  user,
  onClose,
  onSent,
  onError,
}: SendUserMessageDialogProps) {
  const { t } = useTranslation();
  const apiFetch = useAuthorizedFetch();
  const [message, setMessage] = useState('');
  const [buttons, setButtons] = useState<InlineButtonInput[]>([
    { text: '', url: '', callbackData: '', type: 'url' },
  ]);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMessage('');
    setButtons([{ text: '', url: '', callbackData: '', type: 'url' }]);
    setAttachment(null);
    setError(null);
  }, [open, user?.id]);

  const handleSend = async () => {
    if (!user) return;
    if (!message.trim()) {
      setError(t('users.messageDialog.validation'));
      return;
    }

    const inlineErrors = validateInlineButtons(buttons);
    if (inlineErrors.length) {
      const inlineError = inlineErrors[0] as InlineButtonValidationError;
      const index = inlineError.index + 1;
      const messageMap: Record<InlineButtonValidationError['code'], string> = {
        missing_text: t('users.messageDialog.validationInlineButtonText', { index }),
        missing_url: t('users.messageDialog.validationInlineButtonUrl', { index }),
        invalid_url: t('users.messageDialog.validationInlineButtonUrlInvalid', { index }),
        missing_callback: t('users.messageDialog.validationInlineButtonCallback', { index }),
        callback_too_long: t('users.messageDialog.validationInlineButtonCallbackLength', { index }),
      };
      setError(messageMap[inlineError.code]);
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
        const uploadResponse = await apiFetch(`${API_BASE}/messages/outbound/attachments`, {
          method: 'POST',
          body: formData,
        });
        if (!uploadResponse.ok) {
          const text = await uploadResponse.text();
          throw new Error(text || `Status ${uploadResponse.status}`);
        }
        const uploaded = (await uploadResponse.json()) as { url?: string };
        attachmentUrl = uploaded.url;
      }

      const htmlFromMarkdown = marked.parse(message, {
        gfm: true,
        breaks: false,
      });
      const htmlMessage = formatHtmlForTelegram(
        typeof htmlFromMarkdown === 'string' ? htmlFromMarkdown : ''
      );

      const response = await apiFetch(`${API_BASE}/messages/outbound/users/${user.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: htmlMessage,
          parseMode: 'HTML',
          inlineButtons: inlineButtons.length ? inlineButtons : undefined,
          attachmentUrl,
        }),
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Status ${response.status}`);
      }

      const successMessage = t('users.messageDialog.successSingle');
      onSent?.(successMessage);
      onClose();
    } catch (err) {
      const messageText = (err as Error).message;
      setError(messageText);
      onError?.(messageText);
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => (!sending ? onClose() : undefined)}
      fullWidth
      maxWidth="md"
    >
      <DialogTitle>
        {t('users.messageDialog.titleSingle', {
          name: user?.displayName || user?.username || `ID ${user?.telegramId ?? '—'}`,
        })}
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {user ? (
            <Typography variant="body2" color="text.secondary">
              {t('users.messageDialog.recipientSingle', {
                name: user.displayName || user.username || `ID ${user.telegramId}`,
                id: user.id,
              })}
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
          disabled={sending || !user}
        >
          {t('users.messageDialog.buttonLabel')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default SendUserMessageDialog;
