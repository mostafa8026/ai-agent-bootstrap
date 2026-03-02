import { Box, Card, CardContent, Grid, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';

export default function DashboardPage() {
  const { t } = useTranslation();

  const cards = [
    {
      title: t('nav.users'),
      description: t('overview.cards.users.description', 'Manage users and access roles.'),
    },
    {
      title: t('nav.tickets'),
      description: t('overview.cards.tickets.description', 'Track and respond to user support tickets.'),
    },
    {
      title: t('nav.messages'),
      description: t('overview.cards.messages.description', 'Manage outbound messages and delivery states.'),
    },
  ];

  return (
    <Stack spacing={3} sx={{ p: { xs: 1, md: 2 } }}>
      <Box>
        <Typography variant="h4" fontWeight={700}>
          {t('nav.dashboard')}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {t('overview.subtitle', 'Core operational overview for this boilerplate.')}
        </Typography>
      </Box>

      <Grid container spacing={2}>
        {cards.map((card) => (
          <Grid key={card.title} size={{ xs: 12, md: 4 }}>
            <Card variant="outlined" sx={{ height: '100%' }}>
              <CardContent>
                <Typography variant="h6" gutterBottom>
                  {card.title}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {card.description}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
    </Stack>
  );
}
