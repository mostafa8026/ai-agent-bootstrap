import { CircularProgress, Button, Stack, type ButtonProps } from '@mui/material';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

type Props = {
  label: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
  startIcon?: ButtonProps['startIcon'];
  confirmStartIcon?: ButtonProps['startIcon'];
  color?: ButtonProps['color'];
  confirmColor?: ButtonProps['color'];
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
};

function ConfirmActionButton({
  label,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  startIcon,
  confirmStartIcon,
  color = 'primary',
  confirmColor,
  variant = 'contained',
  size = 'medium',
  disabled,
  loading,
  fullWidth,
}: Props) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const isDisabled = Boolean(disabled || loading || pending);

  const handlePrimaryClick = useCallback(async () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setPending(true);
    try {
      await onConfirm();
    } finally {
      setPending(false);
      setConfirming(false);
    }
  }, [confirming, onConfirm]);

  const handleCancel = useCallback(() => {
    setConfirming(false);
    onCancel?.();
  }, [onCancel]);

  const resolvedLabel = confirming
    ? confirmLabel ?? t('common.actions.confirm')
    : label;
  const resolvedColor = confirming ? confirmColor ?? color : color;
  const resolvedIcon = loading || pending
    ? <CircularProgress color="inherit" size={14} />
    : confirming
      ? confirmStartIcon
      : startIcon;

  return (
    <Stack direction="row" spacing={1} alignItems="center">
      <Button
        color={resolvedColor}
        variant={variant}
        size={size}
        onClick={handlePrimaryClick}
        disabled={isDisabled}
        startIcon={resolvedIcon}
        fullWidth={fullWidth}
      >
        {resolvedLabel}
      </Button>
      {confirming ? (
        <Button
          variant="text"
          size={size}
          onClick={handleCancel}
          disabled={isDisabled}
        >
          {cancelLabel ?? t('common.actions.cancel')}
        </Button>
      ) : null}
    </Stack>
  );
}

export default ConfirmActionButton;
