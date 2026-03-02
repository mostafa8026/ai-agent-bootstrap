import {
  Alert,
  Box,
  Button,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import LanguageSwitcher from '../components/LanguageSwitcher';

function LoginPage() {
  const { t, i18n } = useTranslation();
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const redirectTo = '/';
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const language = i18n.language?.startsWith('fa') ? 'fa' : 'en';

  useEffect(() => {
    if (user) {
      navigate(redirectTo, { replace: true });
    }
  }, [navigate, redirectTo, user]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    const result = await login(username, password);
    if (result.success) {
      navigate(redirectTo, { replace: true });
    } else {
      setError(result.error ?? t('auth.loginError'));
    }
    setSubmitting(false);
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        p: 3,
        position: 'relative',
        background:
          'radial-gradient(circle at 20% 20%, rgba(14, 165, 233, 0.08), transparent 25%), linear-gradient(135deg, #f8fafc, #e2e8f0)',
      }}
    >
      <Paper
        elevation={6}
        sx={{
        maxWidth: 420,
        width: '100%',
        p: 4,
        borderRadius: 3,
        backdropFilter: 'blur(12px)',
      }}
    >
        <Stack spacing={2} component="form" onSubmit={handleSubmit}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="h6" className="font-semibold">
              {t('brand')}
            </Typography>
            <LanguageSwitcher
              value={language}
              onChange={(lng) => void i18n.changeLanguage(lng)}
              buttonSx={{
                width: 36,
                height: 36,
                boxShadow: '0 8px 20px rgba(15,23,42,0.12)',
                backgroundColor: 'background.paper',
              }}
              color="primary"
            />
          </Stack>
          <Stack spacing={0.5}>
            <Typography variant="h5" className="font-semibold">
              {t('auth.title')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('auth.subtitle')}
            </Typography>
          </Stack>
          {error ? <Alert severity="error">{error}</Alert> : null}
          <TextField
            label={t('auth.username')}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            fullWidth
            autoComplete="username"
            size="small"
          />
          <TextField
            label={t('auth.password')}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            fullWidth
            autoComplete="current-password"
            size="small"
          />
          <Button type="submit" variant="contained" disabled={submitting}>
            {t('auth.login')}
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}

export default LoginPage;
