import { Autocomplete, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import ContentPasteIcon from '@mui/icons-material/ContentPaste';
import MarkdownEditor from './MarkdownEditor';

export type InlineButtonInput = {
  text: string;
  url?: string;
  callbackData?: string;
  type?: 'url' | 'callback';
};

export type CallbackPreset = {
  label: string;
  value: string;
};

export type InlineButtonValidationErrorCode =
  | 'missing_text'
  | 'missing_url'
  | 'missing_callback'
  | 'invalid_url'
  | 'callback_too_long';

export type InlineButtonValidationError = {
  index: number;
  code: InlineButtonValidationErrorCode;
};

type Labels = {
  messagePlaceholder?: string;
  markdownHelperText?: string;
  inlineButtonsTitle?: string;
  addButton?: string;
  removeButton?: string;
  buttonTextLabel?: string;
  buttonUrlLabel?: string;
  buttonCallbackLabel?: string;
  buttonCallbackPlaceholder?: string;
  buttonTypeLabel?: string;
  buttonTypeUrl?: string;
  buttonTypeCallback?: string;
  attachmentLabel?: string;
  pasteLabel?: string;
};

type MessageComposerProps = {
  message: string;
  onMessageChange: (value: string) => void;
  buttons: InlineButtonInput[];
  onButtonsChange: (buttons: InlineButtonInput[]) => void;
  attachment: File | null;
  onAttachmentChange: (file: File | null) => void;
  onPasteAttachment?: (file: File) => void;
  labels: Labels;
  callbackPresets?: CallbackPreset[];
};

export const buildInlineKeyboard = (
  buttons: InlineButtonInput[]
): Array<Array<{ text: string; url?: string; callbackData?: string }>> => {
  const rows = buttons
    .map((btn) => ({
      text: (btn.text ?? '').trim(),
      type: btn.type ?? (btn.callbackData ? 'callback' : 'url'),
      url: (btn.url ?? '').trim(),
      callbackData: (btn.callbackData ?? '').trim(),
    }))
    .filter((btn) => btn.text)
    .map((btn) => {
      if (btn.type === 'callback') {
        if (!btn.callbackData) return null;
        return { text: btn.text, callbackData: btn.callbackData };
      }
      if (!btn.url) return null;
      return { text: btn.text, url: btn.url };
    })
    .filter((btn): btn is NonNullable<typeof btn> => btn !== null);

  return rows.length ? rows.map((btn) => [btn]) : [];
};

export const validateInlineButtons = (
  buttons: InlineButtonInput[]
): InlineButtonValidationError[] => {
  const errors: InlineButtonValidationError[] = [];
  const isValidUrl = (value: string) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  };
  buttons.forEach((btn, index) => {
    const text = (btn.text ?? '').trim();
    const url = (btn.url ?? '').trim();
    const callbackData = (btn.callbackData ?? '').trim();
    const type = btn.type ?? (callbackData ? 'callback' : 'url');
    if (!text && !url && !callbackData) {
      return;
    }
    if (!text) {
      errors.push({ index, code: 'missing_text' });
      return;
    }
    if (type === 'callback') {
      if (!callbackData) {
        errors.push({ index, code: 'missing_callback' });
        return;
      }
      if (callbackData.length > 64) {
        errors.push({ index, code: 'callback_too_long' });
        return;
      }
      return;
    }
    if (!url) {
      errors.push({ index, code: 'missing_url' });
      return;
    }
    if (!isValidUrl(url)) {
      errors.push({ index, code: 'invalid_url' });
    }
  });
  return errors;
};

const MessageComposer = ({
  message,
  onMessageChange,
  buttons,
  onButtonsChange,
  attachment,
  onAttachmentChange,
  onPasteAttachment,
  labels,
  callbackPresets,
}: MessageComposerProps) => {
  const handlePasteClick = async () => {
    const handler = onPasteAttachment ?? onAttachmentChange;
    if (!handler) return;
    const clipboard = navigator.clipboard;
    if (!clipboard?.read) return;
    try {
      const items = await clipboard.read();
      for (const item of items) {
        const type = item.types.find(
          (entry) => entry.startsWith('image/') || entry === 'application/pdf'
        );
        if (!type) continue;
        const blob = await item.getType(type);
        const ext = type === 'image/jpeg' ? 'jpg' : type.split('/')[1] ?? 'bin';
        const file = new File([blob], `paste-${Date.now()}.${ext}`, { type });
        handler(file);
        break;
      }
    } catch {
      // Clipboard access can be blocked by browser permissions; fall back silently.
    }
  };

  const ensureType = (btn: InlineButtonInput): 'url' | 'callback' =>
    btn.type ?? (btn.callbackData ? 'callback' : 'url');

  const updateButton = (
    index: number,
    key: 'text' | 'url' | 'callbackData' | 'type',
    value: string
  ) => {
    onButtonsChange(
      buttons.map((btn, idx) => {
        if (idx !== index) return btn;
        const next: InlineButtonInput = { ...btn, [key]: value };
        if (key === 'type') {
          const nextType = value as 'url' | 'callback';
          if (nextType === 'url') {
            next.callbackData = '';
          } else {
            next.url = '';
          }
          next.type = nextType;
        }
        return next;
      })
    );
  };

  const removeButton = (index: number) => {
    if (buttons.length <= 1) {
      onButtonsChange([{ text: '', url: '', callbackData: '', type: 'url' }]);
      return;
    }
    onButtonsChange(buttons.filter((_, idx) => idx !== index));
  };

  return (
    <Stack spacing={2}>
      <MarkdownEditor
        value={message}
        onChange={onMessageChange}
        placeholder={labels.messagePlaceholder}
        helperText={labels.markdownHelperText}
        onPasteFile={onPasteAttachment ?? onAttachmentChange}
      />
      <Stack spacing={1}>
        {labels.inlineButtonsTitle ? (
          <Typography variant="subtitle2" className="font-semibold">
            {labels.inlineButtonsTitle}
          </Typography>
        ) : null}
        {/* Inline button row: label field, action type selector, destination (URL or callback), and remove control */}
        {buttons.map((btn, idx) => {
          const type = ensureType(btn);
          const callbackOptions = callbackPresets ?? [];
          return (
            <Stack
              key={idx}
              direction={{ xs: 'column', md: 'row' }}
              spacing={1}
              alignItems={{ xs: 'stretch', md: 'center' }}
            >
              {/* Button label text */}
              <TextField
                label={labels.buttonTextLabel}
                value={btn.text}
                onChange={(e) => updateButton(idx, 'text', e.target.value)}
                fullWidth
                className="md:basis-1/3 md:flex-none"
                size="small"
              />
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} flex={1}>
                {/* Choose URL vs callback */}
                <TextField
                  select
                  label={labels.buttonTypeLabel}
                  value={type}
                  onChange={(e) => updateButton(idx, 'type', e.target.value)}
                  fullWidth
                  className="md:max-w-[200px]"
                  size="small"
                >
                  <MenuItem value="url">{labels.buttonTypeUrl ?? 'URL'}</MenuItem>
                  <MenuItem value="callback">{labels.buttonTypeCallback ?? 'Callback'}</MenuItem>
                </TextField>
                {type === 'url' ? (
                  /* Link destination */
                  <TextField
                    label={labels.buttonUrlLabel}
                    value={btn.url ?? ''}
                    onChange={(e) => updateButton(idx, 'url', e.target.value)}
                    fullWidth
                    className="flex-1"
                    size="small"
                  />
                ) : (
                  /* Callback data with menu presets */
                  <Autocomplete
                    freeSolo
                    options={callbackOptions.map((preset) => preset.value)}
                    value={btn.callbackData ?? ''}
                    onChange={(_, value) => updateButton(idx, 'callbackData', value ?? '')}
                    className="flex-1"
                    renderOption={(props, option) => {
                      const preset = callbackOptions.find((p) => p.value === option);
                      return (
                        <li {...props}>
                          <Stack spacing={0.25}>
                            <Typography variant="body2">{option}</Typography>
                            {preset?.label ? (
                              <Typography variant="caption" color="text.secondary">
                                {preset.label}
                              </Typography>
                            ) : null}
                          </Stack>
                        </li>
                      );
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label={labels.buttonCallbackLabel}
                        placeholder={labels.buttonCallbackPlaceholder}
                        fullWidth
                        size="small"
                      />
                    )}
                  />
                )}
              </Stack>
              {/* Remove this inline button */}
              <Button
                variant="text"
                color="error"
                size="small"
                startIcon={<DeleteIcon />}
                onClick={() => removeButton(idx)}
                disabled={
                  buttons.length === 1 &&
                  !btn.text &&
                  !(btn.url ?? '') &&
                  !(btn.callbackData ?? '')
                }
                className="md:self-center"
              >
                {labels.removeButton}
              </Button>
            </Stack>
          );
        })}
        <Button
          variant="outlined"
          size="small"
          startIcon={<AddIcon />}
          onClick={() =>
            onButtonsChange([...buttons, { text: '', url: '', callbackData: '', type: 'url' }])
          }
        >
          {labels.addButton}
        </Button>
      </Stack>
      {/* Optional attachment upload for the outbound message */}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
        <Button
          variant="outlined"
          size="small"
          startIcon={<ContentPasteIcon />}
          onClick={handlePasteClick}
          sx={{ flexBasis: '16.666%', flexShrink: 0 }}
        >
          {labels.pasteLabel ?? 'Paste'}
        </Button>
        <Button
          variant="outlined"
          component="label"
          size="small"
          startIcon={<CloudUploadIcon />}
          sx={{ flex: 1 }}
        >
          {attachment ? attachment.name : labels.attachmentLabel}
          <input
            hidden
            type="file"
            accept="image/*,application/pdf"
            onChange={(e) => onAttachmentChange(e.target.files?.[0] ?? null)}
          />
        </Button>
      </Stack>
    </Stack>
  );
};

export default MessageComposer;
