import TranslateOutlined from '@mui/icons-material/TranslateOutlined';
import { IconButton, Menu, MenuItem, Tooltip } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

type Language = 'en' | 'fa';

type LanguageSwitcherProps = {
  value: Language;
  onChange: (lang: Language) => void;
  tooltip?: string;
  buttonSx?: SxProps<Theme>;
  color?: 'default' | 'inherit' | 'primary' | 'secondary';
};

export function LanguageSwitcher({
  value,
  onChange,
  tooltip,
  buttonSx,
  color = 'inherit',
}: LanguageSwitcherProps) {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);

  return (
    <>
      <Tooltip title={tooltip ?? t('actions.language')}>
        <IconButton
          color={color}
          aria-label={t('actions.language')}
          onClick={(event) => setAnchorEl(event.currentTarget)}
          sx={buttonSx}
          size="small"
        >
          <TranslateOutlined fontSize="small" />
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      >
        {(['en', 'fa'] as Language[]).map((lng) => (
          <MenuItem
            key={lng}
            selected={value === lng}
            onClick={() => {
              onChange(lng);
              setAnchorEl(null);
            }}
          >
            {t(`languages.${lng}`)}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

export default LanguageSwitcher;
