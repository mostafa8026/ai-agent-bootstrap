import { Button, Stack, Typography, useTheme } from '@mui/material';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import SimpleMDE from 'react-simplemde-editor';
import EasyMDE from 'easymde';
import 'easymde/dist/easymde.min.css';

type Placeholder = {
  label: string;
  value: string;
};

type Props = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  helperText?: string;
  placeholders?: Placeholder[];
  direction?: 'ltr' | 'rtl';
  onPasteFile?: (file: File) => void;
};

const MarkdownEditor = ({
  value,
  onChange,
  placeholder,
  helperText,
  placeholders,
  direction: directionProp,
  onPasteFile,
}: Props) => {
  const theme = useTheme();
  const direction = directionProp ?? theme.direction ?? 'ltr';
  const mdeRef = useRef<EasyMDE | null>(null);

  const toolbar = useMemo(
    () => [
      { name: 'bold', action: EasyMDE.toggleBold, title: 'Bold', text: 'B' },
      { name: 'italic', action: EasyMDE.toggleItalic, title: 'Italic', text: 'I' },
      { name: 'strikethrough', action: EasyMDE.toggleStrikethrough, title: 'Strikethrough', text: 'S' },
      '|',
      { name: 'quote', action: EasyMDE.toggleBlockquote, title: 'Quote', text: '❝' },
      { name: 'unordered-list', action: EasyMDE.toggleUnorderedList, title: 'Unordered List', text: '•' },
      { name: 'ordered-list', action: EasyMDE.toggleOrderedList, title: 'Ordered List', text: '1.' },
      '|',
      { name: 'link', action: EasyMDE.drawLink, title: 'Link', text: '🔗' },
      { name: 'code', action: EasyMDE.toggleCodeBlock, title: 'Code', text: '<>' },
      { name: 'preview', action: EasyMDE.togglePreview, title: 'Preview', text: '👁' },
      { name: 'guide', action: 'https://www.markdownguide.org/basic-syntax/', title: 'Guide', text: '?' },
    ],
    []
  );

  const options = useMemo(
    () => ({
      spellChecker: false,
      placeholder: placeholder ?? '',
      direction,
      status: false,
      autofocus: false,
      autoDownloadFontAwesome: false,
      toolbar: toolbar as unknown as EasyMDE.ToolbarIcon[],
    }),
    [direction, placeholder, toolbar]
  );

  const insertPlaceholder = useCallback((token: string) => {
    const mde = mdeRef.current;
    if (!mde) return;
    const cm = mde.codemirror;
    cm.focus();
    cm.replaceSelection(token);
  }, []);

  useEffect(() => {
    const mde = mdeRef.current;
    if (!mde || !onPasteFile) return;
    const cm = mde.codemirror;
    const handler = (_: unknown, event: ClipboardEvent) => {
      const items = Array.from(event.clipboardData?.items ?? []);
      if (!items.length) return;
      const fileItem =
        items.find((item) => item.kind === 'file' && item.type.startsWith('image/')) ??
        items.find((item) => item.kind === 'file');
      if (!fileItem) return;
      const file = fileItem.getAsFile();
      if (!file) return;
      if (
        file.type &&
        !file.type.startsWith('image/') &&
        file.type !== 'application/pdf'
      ) {
        return;
      }
      onPasteFile(file);
      event.preventDefault();
    };
    cm.on('paste', handler as unknown as (cm: unknown, event: Event) => void);
    return () => {
      cm.off('paste', handler as unknown as (cm: unknown, event: Event) => void);
    };
  }, [onPasteFile]);

  return (
    <Stack spacing={0.75} sx={{ direction }}>
      <SimpleMDE
        className="markdown-editor"
        value={value}
        getMdeInstance={(instance) => {
          mdeRef.current = instance;
        }}
        onChange={(val) => onChange(val ?? '')}
        options={options}
      />
      {placeholders?.length ? (
        <Stack direction="row" spacing={1} flexWrap="wrap">
          {placeholders.map((ph) => (
            <Button
              key={ph.value}
              size="small"
              variant="outlined"
              onClick={() => insertPlaceholder(ph.value)}
            >
              {ph.label}
            </Button>
          ))}
        </Stack>
      ) : null}
      {helperText ? (
        <Typography variant="caption" color="text.secondary">
          {helperText}
        </Typography>
      ) : null}
    </Stack>
  );
};

export default MarkdownEditor;
