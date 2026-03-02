import { Button, Stack, Typography } from '@mui/material';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

type Props = {
  text?: string | null;
  maxLength?: number;
  link?: string | null;
};

function ExpandableText({ text, maxLength = 180, link }: Props) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const { display, isLong } = useMemo(() => {
    if (!text) return { display: '—', isLong: false };
    const trimmed = text.trim();
    const long = trimmed.length > maxLength;
    const shown = long && !expanded ? `${trimmed.slice(0, maxLength)}…` : trimmed;
    return { display: shown, isLong: long };
  }, [text, maxLength, expanded]);

  const content = link ? (
    <a href={link} target="_blank" rel="noreferrer" className="text-primary-500">
      {display}
    </a>
  ) : (
    <Typography variant="body2" sx={{ whiteSpace: 'normal' }}>
      {display}
    </Typography>
  );

  return (
    <Stack spacing={0.5} sx={{ maxWidth: '100%' }}>
      {content}
      {isLong ? (
        <Button
          size="small"
          variant="text"
          onClick={() => setExpanded((prev) => !prev)}
          sx={{ alignSelf: 'flex-start', px: 0.5, minWidth: 0 }}
        >
          {expanded ? t('common.actions.showLess') : t('common.actions.readMore')}
        </Button>
      ) : null}
    </Stack>
  );
}

export default ExpandableText;
