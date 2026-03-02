import {
  Alert,
  Button,
  FormControlLabel,
  Paper,
  Stack,
  Switch,
  Tab,
  Tabs,
  Typography,
} from '@mui/material';
import { Link } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import TextField from '@mui/material/TextField';
import MarkdownEditor from '../components/MarkdownEditor';
import { API_BASE } from '../shared/api';
import { useAuthorizedFetch } from '../auth/useAuthorizedFetch';

function SettingsPage() {
  const { t } = useTranslation();
  const apiFetch = useAuthorizedFetch();
  const [channelJoinRequiredEnabled, setChannelJoinRequiredEnabled] = useState(false);
  const [channelJoinRequiredAfter, setChannelJoinRequiredAfter] = useState(2);
  const [channelJoinChatId, setChannelJoinChatId] = useState('');
  const [channelJoinUrl, setChannelJoinUrl] = useState('');
  const [licenseUtmSource, setLicenseUtmSource] = useState('app');
  const [licenseUtmMedium, setLicenseUtmMedium] = useState('license');
  const [zarinpalMerchantId, setZarinpalMerchantId] = useState('');
  const [tetherWalletAddress, setTetherWalletAddress] = useState('');
  const [tetherNetwork, setTetherNetwork] = useState('TRON');
  const [donationUsdToTomanRate, setDonationUsdToTomanRate] = useState(60000);
  const [donationTitleFa, setDonationTitleFa] = useState('');
  const [donationTitleEn, setDonationTitleEn] = useState('');
  const [donationTitleAr, setDonationTitleAr] = useState('');
  const [donationDescriptionTomanFa, setDonationDescriptionTomanFa] = useState('');
  const [donationDescriptionTomanEn, setDonationDescriptionTomanEn] = useState('');
  const [donationDescriptionTomanAr, setDonationDescriptionTomanAr] = useState('');
  const [donationDescriptionUsdFa, setDonationDescriptionUsdFa] = useState('');
  const [donationDescriptionUsdEn, setDonationDescriptionUsdEn] = useState('');
  const [donationDescriptionUsdAr, setDonationDescriptionUsdAr] = useState('');
  const [donationOnlineEnabledToman, setDonationOnlineEnabledToman] = useState(true);
  const [donationOnlineEnabledUsd, setDonationOnlineEnabledUsd] = useState(true);
  const [zarinpalCallbackOrigin, setZarinpalCallbackOrigin] = useState('');
  const [ticketInProgressMessageFa, setTicketInProgressMessageFa] = useState('');
  const [ticketInProgressMessageEn, setTicketInProgressMessageEn] = useState('');
  const [ticketInProgressMessageAr, setTicketInProgressMessageAr] = useState('');
  const [rulesTextFa, setRulesTextFa] = useState('');
  const [rulesTextEn, setRulesTextEn] = useState('');
  const [rulesTextAr, setRulesTextAr] = useState('');
  const [rulesAcceptedMessageFa, setRulesAcceptedMessageFa] = useState('');
  const [rulesAcceptedMessageEn, setRulesAcceptedMessageEn] = useState('');
  const [rulesAcceptedMessageAr, setRulesAcceptedMessageAr] = useState('');
  const [rulesVersion, setRulesVersion] = useState(1);
  const [helpMessageFa, setHelpMessageFa] = useState('');
  const [helpMessageEn, setHelpMessageEn] = useState('');
  const [helpMessageAr, setHelpMessageAr] = useState('');
  const [helpMediaUrl, setHelpMediaUrl] = useState('');
  const [helpMediaType, setHelpMediaType] = useState('');
  const [helpMediaUploading, setHelpMediaUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'general' | 'donations' | 'rules' | 'messages' | 'channel'>('general');
  const [loaded, setLoaded] = useState(false);

  const ticketPlaceholders = useMemo(
    () => [
      { label: t('settings.fields.ticketPlaceholderPublicId'), value: '{publicId}' },
      { label: t('settings.fields.ticketPlaceholderTitle'), value: '{title}' },
    ],
    [t]
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const resp = await apiFetch(`${API_BASE}/settings`);
        if (!resp.ok) {
          const text = await resp.text();
          throw new Error(text || `Status ${resp.status}`);
        }
        const body = await resp.json();
        if (active && body) {
          setChannelJoinRequiredEnabled(body.channelJoinRequiredEnabled ?? false);
          setChannelJoinRequiredAfter(body.channelJoinRequiredAfter ?? 2);
          setChannelJoinChatId(body.channelJoinChatId ?? '');
          setChannelJoinUrl(body.channelJoinUrl ?? '');
          setLicenseUtmSource(body.licenseUtmSource ?? 'app');
          setLicenseUtmMedium(body.licenseUtmMedium ?? 'license');
          setZarinpalMerchantId(body.zarinpalMerchantId ?? '');
          setTetherWalletAddress(body.tetherWalletAddress ?? '');
          setTetherNetwork(body.tetherNetwork ?? 'TRON');
          setDonationUsdToTomanRate(body.donationUsdToTomanRate ?? 60000);
          setDonationTitleFa(body.donationTitleFa ?? '');
          setDonationTitleEn(body.donationTitleEn ?? '');
          setDonationTitleAr(body.donationTitleAr ?? '');
          setDonationDescriptionTomanFa(body.donationDescriptionTomanFa ?? '');
          setDonationDescriptionTomanEn(body.donationDescriptionTomanEn ?? '');
          setDonationDescriptionTomanAr(body.donationDescriptionTomanAr ?? '');
          setDonationDescriptionUsdFa(body.donationDescriptionUsdFa ?? '');
          setDonationDescriptionUsdEn(body.donationDescriptionUsdEn ?? '');
          setDonationDescriptionUsdAr(body.donationDescriptionUsdAr ?? '');
          setDonationOnlineEnabledToman(body.donationOnlineEnabledToman ?? true);
          setDonationOnlineEnabledUsd(body.donationOnlineEnabledUsd ?? true);
          setZarinpalCallbackOrigin(body.zarinpalCallbackOrigin ?? '');
          setTicketInProgressMessageFa(body.ticketInProgressMessageFa ?? '');
          setTicketInProgressMessageEn(body.ticketInProgressMessageEn ?? '');
          setTicketInProgressMessageAr(body.ticketInProgressMessageAr ?? '');
          setRulesTextFa(body.rulesTextFa ?? '');
          setRulesTextEn(body.rulesTextEn ?? '');
          setRulesTextAr(body.rulesTextAr ?? '');
          setRulesAcceptedMessageFa(body.rulesAcceptedMessageFa ?? '');
          setRulesAcceptedMessageEn(body.rulesAcceptedMessageEn ?? '');
          setRulesAcceptedMessageAr(body.rulesAcceptedMessageAr ?? '');
          setRulesVersion(body.rulesVersion ?? 1);
          setHelpMessageFa(body.helpMessageFa ?? '');
          setHelpMessageEn(body.helpMessageEn ?? '');
          setHelpMessageAr(body.helpMessageAr ?? '');
          setHelpMediaUrl(body.helpMediaUrl ?? '');
          setHelpMediaType(body.helpMediaType ?? '');
          setLoaded(true);
        }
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
  }, [apiFetch]);

  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => {
      void save({ silent: true });
    }, 800);
    return () => clearTimeout(timer);
  }, [
    loaded,
    channelJoinRequiredEnabled,
    channelJoinRequiredAfter,
    channelJoinChatId,
    channelJoinUrl,
    licenseUtmSource,
    licenseUtmMedium,
    zarinpalMerchantId,
    tetherWalletAddress,
    tetherNetwork,
    donationUsdToTomanRate,
    donationTitleFa,
    donationTitleEn,
    donationTitleAr,
    donationDescriptionTomanFa,
    donationDescriptionTomanEn,
    donationDescriptionTomanAr,
    donationDescriptionUsdFa,
    donationDescriptionUsdEn,
    donationDescriptionUsdAr,
    donationOnlineEnabledToman,
    donationOnlineEnabledUsd,
    zarinpalCallbackOrigin,
    ticketInProgressMessageFa,
    ticketInProgressMessageEn,
    ticketInProgressMessageAr,
    rulesTextFa,
    rulesTextEn,
    rulesTextAr,
    rulesAcceptedMessageFa,
    rulesAcceptedMessageEn,
    rulesAcceptedMessageAr,
    helpMessageFa,
    helpMessageEn,
    helpMessageAr,
    helpMediaUrl,
    helpMediaType,
  ]);

  const save = async (options?: { forceRulesReaccept?: boolean; silent?: boolean }) => {
    if (options?.silent) {
      setAutoSaving(true);
    } else {
      setSaving(true);
    }
    setError(null);
    setInfo(null);
    try {
      const resp = await apiFetch(`${API_BASE}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelJoinRequiredEnabled,
          channelJoinRequiredAfter: Number(channelJoinRequiredAfter) || 2,
          channelJoinChatId,
          channelJoinUrl,
          licenseUtmSource,
          licenseUtmMedium,
          zarinpalMerchantId,
          tetherWalletAddress,
          tetherNetwork,
          donationUsdToTomanRate: Number(donationUsdToTomanRate) || 60000,
          donationTitleFa,
          donationTitleEn,
          donationTitleAr,
          donationDescriptionTomanFa,
          donationDescriptionTomanEn,
          donationDescriptionTomanAr,
          donationDescriptionUsdFa,
          donationDescriptionUsdEn,
          donationDescriptionUsdAr,
          donationOnlineEnabledToman,
          donationOnlineEnabledUsd,
          zarinpalCallbackOrigin,
          ticketInProgressMessageFa,
          ticketInProgressMessageEn,
          ticketInProgressMessageAr,
          rulesTextFa,
          rulesTextEn,
          rulesTextAr,
          rulesAcceptedMessageFa,
          rulesAcceptedMessageEn,
          rulesAcceptedMessageAr,
          helpMessageFa,
          helpMessageEn,
          helpMessageAr,
          helpMediaUrl,
          helpMediaType,
          forceRulesReaccept: options?.forceRulesReaccept ?? false,
        }),
      });
      if (!resp.ok) {
        const body = await resp.text();
        throw new Error(body || `Status ${resp.status}`);
      }
      const saved = await resp.json().catch(() => null);
      if (saved) {
        setRulesVersion(saved.rulesVersion ?? rulesVersion);
      }
      if (!options?.silent) {
        setInfo(t('settings.saved'));
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      if (options?.silent) {
        setAutoSaving(false);
      } else {
        setSaving(false);
      }
    }
  };

  const handleHelpMediaUpload = async (file: File | null) => {
    if (!file) return;
    setHelpMediaUploading(true);
    setError(null);
    setInfo(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const resp = await apiFetch(`${API_BASE}/settings/help-media`, {
        method: 'POST',
        body: formData,
      });
      if (!resp.ok) {
        const text = await resp.text();
        throw new Error(text || `Status ${resp.status}`);
      }
      const body = await resp.json();
      setHelpMediaUrl(body?.url ?? '');
      setHelpMediaType(body?.type ?? '');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setHelpMediaUploading(false);
    }
  };

  const clearHelpMedia = () => {
    setHelpMediaUrl('');
    setHelpMediaType('');
  };

  return (
    <Stack spacing={2}>
      <Typography variant="h5" className="font-semibold">
        {t('settings.title')}
      </Typography>
      {error ? <Alert severity="error">{error}</Alert> : null}
      {info ? <Alert severity="success">{info}</Alert> : null}
      <Paper className="panel" elevation={0} sx={{ p: 2, borderRadius: 2 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
          <Tabs
            value={activeTab}
            onChange={(_, value) => setActiveTab(value as typeof activeTab)}
            variant="scrollable"
            allowScrollButtonsMobile
          >
            <Tab label={t('settings.tabs.general')} value="general" />
            <Tab label={t('settings.tabs.channel')} value="channel" />
            <Tab label={t('settings.tabs.donations')} value="donations" />
            <Tab label={t('settings.tabs.rules')} value="rules" />
            <Tab label={t('settings.tabs.messages')} value="messages" />
          </Tabs>
          <Typography variant="caption" color="text.secondary">
            {autoSaving || saving ? t('settings.saving') : t('settings.autoSave')}
          </Typography>
        </Stack>

        {activeTab === 'general' && (
          <Stack spacing={2}>
            <Typography variant="subtitle1" className="font-semibold" sx={{ mt: 1 }}>
              {t('settings.fields.licenseTrackingTitle')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('settings.fields.licenseTrackingHint')}
            </Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField
                label={t('settings.fields.licenseUtmSource')}
                fullWidth
                value={licenseUtmSource}
                disabled={loading || saving}
                onChange={(e) => setLicenseUtmSource(e.target.value)}
                helperText={t('settings.fields.licenseUtmSourceHint')}
              />
              <TextField
                label={t('settings.fields.licenseUtmMedium')}
                fullWidth
                value={licenseUtmMedium}
                disabled={loading || saving}
                onChange={(e) => setLicenseUtmMedium(e.target.value)}
                helperText={t('settings.fields.licenseUtmMediumHint')}
              />
            </Stack>
          </Stack>
        )}

        {activeTab === 'channel' && (
          <Stack spacing={2}>
            <Typography variant="subtitle1" className="font-semibold">
              {t('settings.fields.channelJoinTitle')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('settings.fields.channelJoinHint')}
            </Typography>
            <FormControlLabel
              control={
                <Switch
                  checked={channelJoinRequiredEnabled}
                  onChange={(e) => setChannelJoinRequiredEnabled(e.target.checked)}
                  disabled={loading || saving}
                />
              }
              label={t('settings.fields.channelJoinEnabled')}
            />
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField
                type="number"
                label={t('settings.fields.channelJoinAfter')}
                value={channelJoinRequiredAfter}
                disabled={loading || saving}
                onChange={(e) => setChannelJoinRequiredAfter(Number(e.target.value) || 1)}
                helperText={t('settings.fields.channelJoinAfterHint')}
                sx={{ minWidth: 220 }}
              />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField
                label={t('settings.fields.channelJoinChatId')}
                fullWidth
                value={channelJoinChatId}
                disabled={loading || saving}
                onChange={(e) => setChannelJoinChatId(e.target.value)}
                helperText={t('settings.fields.channelJoinChatIdHint')}
              />
              <TextField
                label={t('settings.fields.channelJoinUrl')}
                fullWidth
                value={channelJoinUrl}
                disabled={loading || saving}
                onChange={(e) => setChannelJoinUrl(e.target.value)}
                helperText={t('settings.fields.channelJoinUrlHint')}
              />
            </Stack>
          </Stack>
        )}

        {activeTab === 'donations' && (
          <Stack spacing={2}>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField
                label={t('settings.fields.zarinpalMerchantId')}
                fullWidth
                value={zarinpalMerchantId}
                disabled={loading || saving}
                onChange={(e) => setZarinpalMerchantId(e.target.value)}
              />
              <TextField
                label={t('settings.fields.zarinpalCallbackOrigin')}
                fullWidth
                value={zarinpalCallbackOrigin}
                disabled={loading || saving}
                onChange={(e) => setZarinpalCallbackOrigin(e.target.value)}
                helperText={t('settings.fields.zarinpalCallbackHint')}
              />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField
                label={t('settings.fields.tetherWallet')}
                fullWidth
                value={tetherWalletAddress}
                disabled={loading || saving}
                onChange={(e) => setTetherWalletAddress(e.target.value)}
              />
              <TextField
                label={t('settings.fields.tetherNetwork')}
                fullWidth
                value={tetherNetwork}
                disabled={loading || saving}
                onChange={(e) => setTetherNetwork(e.target.value)}
              />
              <TextField
                type="number"
                label={t('settings.fields.donationRate')}
                value={donationUsdToTomanRate}
                disabled={loading || saving}
                onChange={(e) => setDonationUsdToTomanRate(Number(e.target.value) || 0)}
                helperText={t('settings.fields.donationRateHint')}
                sx={{ minWidth: 200 }}
              />
            </Stack>
            <Typography variant="subtitle1" className="font-semibold">
              {t('settings.fields.donationFlowTitle')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('settings.fields.donationFlowHint')}
            </Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <FormControlLabel
                control={
                  <Switch
                    checked={donationOnlineEnabledToman}
                    onChange={(e) => setDonationOnlineEnabledToman(e.target.checked)}
                    disabled={loading || saving}
                  />
                }
                label={t('settings.fields.donationOnlineToman')}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={donationOnlineEnabledUsd}
                    onChange={(e) => setDonationOnlineEnabledUsd(e.target.checked)}
                    disabled={loading || saving}
                  />
                }
                label={t('settings.fields.donationOnlineUsd')}
              />
            </Stack>
            <Typography variant="subtitle2" className="font-semibold">
              {t('settings.fields.donationMenuTitle')}
            </Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField
                label={t('settings.fields.donationTitleFa')}
                fullWidth
                value={donationTitleFa}
                disabled={loading || saving}
                onChange={(e) => setDonationTitleFa(e.target.value)}
                inputProps={{ dir: 'rtl' }}
              />
              <TextField
                label={t('settings.fields.donationTitleEn')}
                fullWidth
                value={donationTitleEn}
                disabled={loading || saving}
                onChange={(e) => setDonationTitleEn(e.target.value)}
                inputProps={{ dir: 'ltr' }}
              />
              <TextField
                label={t('settings.fields.donationTitleAr')}
                fullWidth
                value={donationTitleAr}
                disabled={loading || saving}
                onChange={(e) => setDonationTitleAr(e.target.value)}
                inputProps={{ dir: 'rtl' }}
              />
            </Stack>
            <Typography variant="subtitle2" className="font-semibold">
              {t('settings.fields.donationDescriptionTomanTitle')}
            </Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <MarkdownEditor
                value={donationDescriptionTomanFa}
                onChange={setDonationDescriptionTomanFa}
                placeholder={t('settings.fields.donationDescriptionTomanFa')}
                direction="rtl"
              />
              <MarkdownEditor
                value={donationDescriptionTomanEn}
                onChange={setDonationDescriptionTomanEn}
                placeholder={t('settings.fields.donationDescriptionTomanEn')}
                direction="ltr"
              />
              <MarkdownEditor
                value={donationDescriptionTomanAr}
                onChange={setDonationDescriptionTomanAr}
                placeholder={t('settings.fields.donationDescriptionTomanAr')}
                direction="rtl"
              />
            </Stack>
            <Typography variant="subtitle2" className="font-semibold">
              {t('settings.fields.donationDescriptionUsdTitle')}
            </Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <MarkdownEditor
                value={donationDescriptionUsdFa}
                onChange={setDonationDescriptionUsdFa}
                placeholder={t('settings.fields.donationDescriptionUsdFa')}
                direction="rtl"
              />
              <MarkdownEditor
                value={donationDescriptionUsdEn}
                onChange={setDonationDescriptionUsdEn}
                placeholder={t('settings.fields.donationDescriptionUsdEn')}
                direction="ltr"
              />
              <MarkdownEditor
                value={donationDescriptionUsdAr}
                onChange={setDonationDescriptionUsdAr}
                placeholder={t('settings.fields.donationDescriptionUsdAr')}
                direction="rtl"
              />
            </Stack>
            <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems="center">
                <Typography variant="body2" color="text.secondary">
                  {t('settings.donations.subtitle')}
                </Typography>
                <Button component={Link} to="/donations" size="small" variant="outlined">
                  {t('settings.donations.title')}
                </Button>
              </Stack>
            </Paper>
          </Stack>
        )}

        {activeTab === 'rules' && (
          <Stack spacing={2}>
            <Typography variant="subtitle1" className="font-semibold">
              {t('settings.fields.rulesTitle')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('settings.fields.rulesHint')}
            </Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <MarkdownEditor
                value={rulesTextFa}
                onChange={setRulesTextFa}
                placeholder={t('settings.fields.rulesTextFa')}
                direction="rtl"
              />
              <MarkdownEditor
                value={rulesTextEn}
                onChange={setRulesTextEn}
                placeholder={t('settings.fields.rulesTextEn')}
                direction="ltr"
              />
              <MarkdownEditor
                value={rulesTextAr}
                onChange={setRulesTextAr}
                placeholder={t('settings.fields.rulesTextAr')}
                direction="rtl"
              />
            </Stack>
            <Typography variant="subtitle2" className="font-semibold">
              {t('settings.fields.rulesAcceptedTitle')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('settings.fields.rulesAcceptedHint')}
            </Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <MarkdownEditor
                value={rulesAcceptedMessageFa}
                onChange={setRulesAcceptedMessageFa}
                placeholder={t('settings.fields.rulesAcceptedMessageFa')}
                direction="rtl"
              />
              <MarkdownEditor
                value={rulesAcceptedMessageEn}
                onChange={setRulesAcceptedMessageEn}
                placeholder={t('settings.fields.rulesAcceptedMessageEn')}
                direction="ltr"
              />
              <MarkdownEditor
                value={rulesAcceptedMessageAr}
                onChange={setRulesAcceptedMessageAr}
                placeholder={t('settings.fields.rulesAcceptedMessageAr')}
                direction="rtl"
              />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="center">
              <Typography variant="body2" color="text.secondary">
                {t('settings.fields.rulesVersion', { version: rulesVersion })}
              </Typography>
              <Button
                variant="outlined"
                onClick={() => save({ forceRulesReaccept: true })}
                disabled={loading || saving}
              >
                {t('settings.fields.rulesForceConfirm')}
              </Button>
            </Stack>
          </Stack>
        )}

        {activeTab === 'messages' && (
          <Stack spacing={2}>
            <Typography variant="subtitle1" className="font-semibold">
              {t('settings.fields.ticketInProgressTitle')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('settings.fields.ticketInProgressHint')}
            </Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <MarkdownEditor
                value={ticketInProgressMessageFa}
                onChange={setTicketInProgressMessageFa}
                placeholder={t('settings.fields.ticketInProgressMessageFa')}
                placeholders={ticketPlaceholders}
                direction="rtl"
              />
              <MarkdownEditor
                value={ticketInProgressMessageEn}
                onChange={setTicketInProgressMessageEn}
                placeholder={t('settings.fields.ticketInProgressMessageEn')}
                placeholders={ticketPlaceholders}
                direction="ltr"
              />
              <MarkdownEditor
                value={ticketInProgressMessageAr}
                onChange={setTicketInProgressMessageAr}
                placeholder={t('settings.fields.ticketInProgressMessageAr')}
                placeholders={ticketPlaceholders}
                direction="rtl"
              />
            </Stack>
            <Typography variant="subtitle1" className="font-semibold">
              {t('settings.fields.helpMessageTitle')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('settings.fields.helpMessageHint')}
            </Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <MarkdownEditor
                value={helpMessageFa}
                onChange={setHelpMessageFa}
                placeholder={t('settings.fields.helpMessageFa')}
                direction="rtl"
              />
              <MarkdownEditor
                value={helpMessageEn}
                onChange={setHelpMessageEn}
                placeholder={t('settings.fields.helpMessageEn')}
                direction="ltr"
              />
              <MarkdownEditor
                value={helpMessageAr}
                onChange={setHelpMessageAr}
                placeholder={t('settings.fields.helpMessageAr')}
                direction="rtl"
              />
            </Stack>
            <Stack
              direction={{ xs: 'column', md: 'row' }}
              spacing={2}
              alignItems={{ xs: 'stretch', md: 'center' }}
            >
              <Button
                variant="outlined"
                component="label"
                size="small"
                disabled={loading || saving || helpMediaUploading}
              >
                {helpMediaUploading
                  ? t('settings.fields.helpMediaUploading')
                  : helpMediaUrl
                    ? t('settings.fields.helpMediaReplace')
                    : t('settings.fields.helpMediaUpload')}
                <input
                  hidden
                  type="file"
                  accept="image/*,video/*"
                  onChange={(e) => handleHelpMediaUpload(e.target.files?.[0] ?? null)}
                />
              </Button>
              <TextField
                label={t('settings.fields.helpMediaUrl')}
                fullWidth
                size="small"
                value={helpMediaUrl}
                InputProps={{ readOnly: true }}
              />
              <Button
                variant="text"
                color="error"
                size="small"
                onClick={clearHelpMedia}
                disabled={!helpMediaUrl || loading || saving || helpMediaUploading}
              >
                {t('settings.fields.helpMediaRemove')}
              </Button>
            </Stack>
            {helpMediaType ? (
              <Typography variant="caption" color="text.secondary">
                {t('settings.fields.helpMediaType', { type: helpMediaType })}
              </Typography>
            ) : null}
          </Stack>
        )}
      </Paper>
    </Stack>
  );
}

export default SettingsPage;
