import createCache from '@emotion/cache';
import { CacheProvider } from '@emotion/react';
import {
  AdminPanelSettingsOutlined,
  BrightnessAuto,
  Brightness4,
  Brightness7,
  ChevronLeftRounded,
  ChevronRightRounded,
  BuildOutlined,
  DashboardOutlined,
  GroupOutlined,
  HubOutlined,
  LogoutRounded,
  MarkEmailReadOutlined,
  Menu as MenuIcon,
  SettingsOutlined,
  SupportAgentOutlined,
  VolunteerActivismOutlined,
} from '@mui/icons-material';
import {
  AppBar,
  Avatar,
  Box,
  CircularProgress,
  CssBaseline,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  ThemeProvider,
  Toolbar,
  Tooltip,
  Typography,
  createTheme,
  responsiveFontSizes,
  useMediaQuery,
} from '@mui/material';
import { Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { RBAC_PERMISSIONS, type RbacPermission } from '@app/utils';
import rtlPlugin from 'stylis-plugin-rtl';
import { useAuth } from './auth/AuthProvider';
import LanguageSwitcher from './components/LanguageSwitcher';
import appLogo from '../assets/logo.png';
import { resolveAdminBasePath } from './shared/admin-base';

import DashboardPage from './pages/dashboard';
import SettingsPage from './pages/settings';
import DonationsPage from './pages/donations';
import DonationsTransactionsPage from './pages/donations-transactions';
import DonationDetailPage from './pages/donation-detail';
import UsersPage from './pages/users';
import UsersTrendsPage from './pages/user-trends';
import UserDetailPage from './pages/user-detail';
import TicketsPage from './pages/tickets';
import TicketDetailPage from './pages/ticket-detail';
import MessagesPage from './pages/messages';
import MessageDetailPage from './pages/message-detail';
import RolesPage from './pages/roles';
import LoginPage from './pages/login';
import ProxiesPage from './pages/proxies';
import DevopsPage from './pages/devops';
import DevopsSlowQueriesPage from './pages/devops-slow-queries';

type Direction = 'ltr' | 'rtl';
type Language = 'en' | 'fa';
type ThemeMode = 'light' | 'dark' | 'system';

const drawerExpandedWidth = 260;
const drawerCollapsedWidth = 88;
const drawerStorageKey = 'adminDrawerCollapsed';
const themeStorageKey = 'adminThemeMode';

export function App() {
  const { t, i18n } = useTranslation();
  const [language, setLanguage] = useState<Language>(i18n.language?.startsWith('fa') ? 'fa' : 'en');
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    if (typeof window === 'undefined') return 'system';
    try {
      const stored = localStorage.getItem(themeStorageKey);
      return stored === 'light' || stored === 'dark' || stored === 'system'
        ? stored
        : 'system';
    } catch {
      return 'system';
    }
  });
  const [direction, setDirection] = useState<Direction>(language === 'fa' ? 'rtl' : 'ltr');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [drawerCollapsed, setDrawerCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem(drawerStorageKey) === 'true';
    } catch {
      return false;
    }
  });
  const isMdUp = useMediaQuery('(min-width:900px)');
  const prefersDarkMode = useMediaQuery('(prefers-color-scheme: dark)');
  const location = useLocation();
  const basePath = resolveAdminBasePath();
  const currentPath =
    basePath && location.pathname.startsWith(basePath)
      ? location.pathname.slice(basePath.length) || '/'
      : location.pathname;
  const mode: 'light' | 'dark' =
    themeMode === 'system' ? (prefersDarkMode ? 'dark' : 'light') : themeMode;
  const isDark = mode === 'dark';
  const { user, loading, hasPermission, logout } = useAuth();
  const isLoginRoute = currentPath === '/login';
  const drawerOffsetWidth = drawerCollapsed ? drawerCollapsedWidth : drawerExpandedWidth;
  const drawerPaperWidth = isMdUp ? drawerOffsetWidth : drawerExpandedWidth;
  const isDrawerCollapsed = isMdUp && drawerCollapsed;

  useEffect(() => {
    const handleLanguageChanged = (lng: string) => {
      const normalized = lng.startsWith('fa') ? 'fa' : 'en';
      setLanguage(normalized);
      setDirection(normalized === 'fa' ? 'rtl' : 'ltr');
      document.documentElement.dir = normalized === 'fa' ? 'rtl' : 'ltr';
      document.documentElement.lang = normalized;
    };

    handleLanguageChanged(i18n.language ?? 'en');
    i18n.on('languageChanged', handleLanguageChanged);
    return () => {
      i18n.off('languageChanged', handleLanguageChanged);
    };
  }, [i18n]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = mode;
  }, [isDark, mode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(drawerStorageKey, String(drawerCollapsed));
    } catch {
      // ignore storage issues
    }
  }, [drawerCollapsed]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(themeStorageKey, themeMode);
    } catch {
      // ignore storage issues
    }
  }, [themeMode]);

  const toggleThemeMode = () => {
    setThemeMode((prev) =>
      prev === 'system' ? 'light' : prev === 'light' ? 'dark' : 'system'
    );
  };

  const cache = useMemo(
    () =>
      createCache({
        key: direction === 'rtl' ? 'mui-rtl' : 'mui',
        stylisPlugins: direction === 'rtl' ? [rtlPlugin] : [],
      }),
    [direction]
  );

  const theme = useMemo(
    () =>
      responsiveFontSizes(
        createTheme({
          direction,
          palette: {
            mode,
            primary: { main: isDark ? '#38bdf8' : '#0f172a' },
            secondary: { main: isDark ? '#22d3ee' : '#0ea5e9' },
            background: {
              default: isDark ? '#0b1220' : '#f8fafc',
              paper: isDark ? '#0f172a' : '#ffffff',
            },
            ...(isDark
              ? {
                  text: { primary: '#e2e8f0', secondary: '#94a3b8' },
                  divider: 'rgba(148, 163, 184, 0.25)',
                }
              : {}),
          },
          typography: {
            fontFamily:
              direction === 'rtl'
                ? '"Vazirmatn", "Noto Sans Arabic", system-ui, -apple-system, sans-serif'
                : 'Inter, "Noto Sans Arabic", system-ui, -apple-system, sans-serif',
          },
          shape: { borderRadius: 12 },
          components: {
            MuiAppBar: {
              styleOverrides: {
                root: { backdropFilter: 'blur(12px)' },
              },
            },
            MuiDrawer: {
              styleOverrides: {
                paper: { backdropFilter: 'blur(12px)' },
              },
            },
            MuiPaper: {
              styleOverrides: {
                root: {
                  transition: 'background-color 150ms ease, border-color 150ms ease, box-shadow 150ms ease',
                },
              },
            },
            MuiListItemButton: {
              styleOverrides: {
                root: { borderRadius: 12 },
              },
            },
          },
        })
      ),
    [direction, isDark, mode]
  );

  const navItems = useMemo(
    () => [
      {
        label: t('nav.dashboard'),
        path: '/dashboard',
        icon: <DashboardOutlined />,
        permission: RBAC_PERMISSIONS.DashboardView,
      },
      {
        label: t('nav.users'),
        path: '/users',
        icon: <GroupOutlined />,
        permission: RBAC_PERMISSIONS.UsersManage,
        children: [
          {
            label: t('nav.users'),
            path: '/users',
            permission: RBAC_PERMISSIONS.UsersManage,
          },
          {
            label: t('nav.userTrends'),
            path: '/users/trends',
            permission: RBAC_PERMISSIONS.UsersManage,
          },
        ],
      },
      {
        label: t('nav.donations'),
        path: '/donations',
        icon: <VolunteerActivismOutlined />,
        permission: RBAC_PERMISSIONS.DonationsManage,
        children: [
          {
            label: t('nav.donationOptions'),
            path: '/donations',
            permission: RBAC_PERMISSIONS.DonationsManage,
          },
          {
            label: t('nav.donationTransactions'),
            path: '/donations/transactions',
            permission: RBAC_PERMISSIONS.DonationsManage,
          },
        ],
      },
      {
        label: t('nav.tickets'),
        path: '/tickets',
        icon: <SupportAgentOutlined />,
        permission: RBAC_PERMISSIONS.TicketsManage,
      },
      {
        label: t('nav.messages'),
        path: '/messages',
        icon: <MarkEmailReadOutlined />,
        permission: RBAC_PERMISSIONS.MessagesManage,
      },
      {
        label: t('nav.proxies'),
        path: '/proxies',
        icon: <HubOutlined />,
        permission: RBAC_PERMISSIONS.ProxiesManage,
      },
      {
        label: t('nav.roles'),
        path: '/roles',
        icon: <AdminPanelSettingsOutlined />,
        permission: RBAC_PERMISSIONS.RolesManage,
      },
      {
        label: t('nav.settings'),
        path: '/settings',
        icon: <SettingsOutlined />,
        permission: RBAC_PERMISSIONS.SettingsManage,
      },
      {
        label: t('nav.devops'),
        path: '/devops',
        icon: <BuildOutlined />,
        permission: RBAC_PERMISSIONS.DevopsManage,
        children: [
          {
            label: t('nav.devopsOverview'),
            path: '/devops',
            permission: RBAC_PERMISSIONS.DevopsManage,
          },
          {
            label: t('nav.devopsSlowQueries'),
            path: '/devops/slow-queries',
            permission: RBAC_PERMISSIONS.DevopsManage,
          },
        ],
      },
    ],
    [t]
  );

  const filteredNavItems = useMemo(
    () =>
      navItems
        .map((item) => {
          const children = item.children?.filter(
            (child) => !child.permission || hasPermission(child.permission),
          );
          const allowedParent =
            !item.permission || hasPermission(item.permission) || (children?.length ?? 0) > 0;
          if (!allowedParent) return null;
          return { ...item, children };
        })
        .filter(Boolean) as typeof navItems,
    [hasPermission, navItems],
  );

  const homePath = useMemo(() => {
    const first = filteredNavItems[0];
    const firstChild = first?.children?.[0];
    return firstChild?.path ?? first?.path ?? '/dashboard';
  }, [filteredNavItems]);
  const redirectTarget = `${currentPath}${location.search}`;

  const navButtonSx = {
    borderRadius: 2,
    mx: 1,
    mb: 0.5,
    px: isDrawerCollapsed ? 1.5 : 2,
    justifyContent: isDrawerCollapsed ? 'center' : 'flex-start',
    color: 'text.primary',
    '& .MuiListItemIcon-root': {
      color: 'inherit',
      minWidth: isDrawerCollapsed ? 0 : 40,
      justifyContent: 'center',
    },
    '&:hover': {
      backgroundColor: isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.04)',
    },
    '&.Mui-selected': {
      backgroundColor: isDark ? 'rgba(56, 189, 248, 0.15)' : 'rgba(14, 165, 233, 0.12)',
      color: isDark ? '#e0f2fe' : 'primary.main',
      '& .MuiListItemIcon-root': { color: isDark ? '#38bdf8' : 'primary.main' },
      '&:hover': {
        backgroundColor: isDark ? 'rgba(56, 189, 248, 0.22)' : 'rgba(14, 165, 233, 0.18)',
      },
    },
  };

  const drawer = (
    <div>
      <Toolbar />
      <Divider />
      <List>
        {filteredNavItems.map((item) => {
          const isActiveParent = currentPath.startsWith(item.path);
          if (!item.children) {
            return (
              <ListItemButton
                key={item.path}
                component={Link}
                to={item.path}
                selected={currentPath === item.path}
                onClick={() => setMobileOpen(false)}
                aria-label={isDrawerCollapsed ? item.label : undefined}
                title={isDrawerCollapsed ? item.label : undefined}
                sx={navButtonSx}
              >
                <ListItemIcon>{item.icon}</ListItemIcon>
                {isDrawerCollapsed ? null : <ListItemText primary={item.label} />}
              </ListItemButton>
            );
          }

          return (
            <Stack key={item.path} spacing={0}>
              {(() => {
                const parentTarget =
                  item.permission && !hasPermission(item.permission) && item.children?.[0]
                    ? item.children[0].path
                    : item.path;
                return (
                <ListItemButton
                  onClick={() => setMobileOpen(false)}
                  component={Link}
                  to={parentTarget}
                  selected={isActiveParent}
                  aria-label={isDrawerCollapsed ? item.label : undefined}
                  title={isDrawerCollapsed ? item.label : undefined}
                  sx={navButtonSx}
                >
                  <ListItemIcon>{item.icon}</ListItemIcon>
                  {isDrawerCollapsed ? null : <ListItemText primary={item.label} />}
                </ListItemButton>
                );
              })()}
              {isDrawerCollapsed ? null : (
                <Stack sx={{ pl: 5, pr: 1 }}>
                  {item.children.map((child) => (
                    <ListItemButton
                      key={child.path}
                      component={Link}
                      to={child.path}
                      selected={currentPath === child.path}
                      onClick={() => setMobileOpen(false)}
                      sx={{ ...navButtonSx, mx: 0 }}
                    >
                      <ListItemText primary={child.label} />
                    </ListItemButton>
                  ))}
                </Stack>
              )}
            </Stack>
          );
        })}
      </List>
    </div>
  );

  const loader = (
    <Box sx={{ display: 'grid', placeItems: 'center', minHeight: '100vh', p: 4 }}>
      <CircularProgress />
    </Box>
  );

  const appShell = (
    <Box
      className="min-h-screen w-full transition-colors duration-300 bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
      sx={{
        display: 'flex',
        backgroundImage: isDark
          ? 'radial-gradient(circle at 20% 20%, rgba(56, 189, 248, 0.08), transparent 25%), radial-gradient(circle at 80% 0%, rgba(34, 211, 238, 0.06), transparent 22%), linear-gradient(135deg, #0b1220, #0f172a)'
          : 'radial-gradient(circle at 20% 20%, rgba(14, 165, 233, 0.04), transparent 25%), linear-gradient(135deg, #f8fafc, #e2e8f0)',
      }}
    >
      <AppBar
        position="fixed"
        color="inherit"
        elevation={0}
        className="backdrop-blur-xl backdrop-saturate-150"
        sx={{
          borderBottom: 1,
          borderColor: 'divider',
          width: { md: `calc(100% - ${drawerOffsetWidth}px)` },
          ml: { md: `${drawerOffsetWidth}px` },
          backgroundColor: isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.92)',
          boxShadow: isDark ? '0 12px 40px rgba(0,0,0,0.35)' : '0 8px 30px rgba(15,23,42,0.08)',
        }}
      >
        <Toolbar>
          {!isMdUp && (
            <IconButton color="inherit" edge="start" onClick={() => setMobileOpen(true)} sx={{ mr: 2 }}>
              <MenuIcon />
            </IconButton>
          )}
          {isMdUp && (
            <Tooltip title={drawerCollapsed ? t('actions.expandMenu') : t('actions.collapseMenu')}>
              <IconButton
                color="inherit"
                edge="start"
                onClick={() => setDrawerCollapsed((prev) => !prev)}
                aria-label={drawerCollapsed ? t('actions.expandMenu') : t('actions.collapseMenu')}
                sx={{ mr: 1 }}
              >
                {drawerCollapsed
                  ? direction === 'rtl'
                    ? <ChevronLeftRounded />
                    : <ChevronRightRounded />
                  : direction === 'rtl'
                    ? <ChevronRightRounded />
                    : <ChevronLeftRounded />}
              </IconButton>
            </Tooltip>
          )}
          <Stack direction="row" alignItems="center" spacing={1.5} sx={{ flexGrow: 1 }}>
            <Box
              component="img"
              src={appLogo}
              alt="Application logo"
              sx={{ height: 30, width: 'auto', display: 'block' }}
            />
            <Typography variant="h6" className="font-semibold">
              {t('brand')}
            </Typography>
          </Stack>
          <Stack direction="row" spacing={1} alignItems="center">
            <LanguageSwitcher
              value={language}
              onChange={(lng) => {
                setLanguage(lng);
                void i18n.changeLanguage(lng);
              }}
              buttonSx={{
                width: 36,
                height: 36,
              }}
            />
            <Tooltip title={`${t('actions.theme')} (${themeMode})`}>
              <IconButton onClick={toggleThemeMode}>
                {themeMode === 'system' ? (
                  <BrightnessAuto />
                ) : themeMode === 'light' ? (
                  <Brightness7 />
                ) : (
                  <Brightness4 />
                )}
              </IconButton>
            </Tooltip>
            {user ? (
              <Stack direction="row" spacing={1} alignItems="center">
                <Avatar
                  sx={{ width: 28, height: 28, bgcolor: 'secondary.main', fontSize: 13 }}
                  src={user?.photoUrl ?? undefined}
                >
                  {(user.displayName || user.username || 'U').slice(0, 1).toUpperCase()}
                </Avatar>
                <Typography variant="body2" color="text.secondary" className="hidden sm:block">
                  {user.displayName || user.authUsername || user.username || t('auth.unknownUser')}
                </Typography>
                <Tooltip title={t('auth.logout')}>
                  <IconButton onClick={logout} color="inherit">
                    <LogoutRounded />
                  </IconButton>
                </Tooltip>
              </Stack>
            ) : null}
          </Stack>
        </Toolbar>
      </AppBar>

      <Box component="nav" sx={{ width: { md: drawerOffsetWidth }, flexShrink: { md: 0 } }} aria-label="admin navigation">
        <Drawer
          variant={isMdUp ? 'permanent' : 'temporary'}
          open={isMdUp ? true : mobileOpen}
          onClose={() => setMobileOpen(false)}
          ModalProps={{ keepMounted: true }}
          PaperProps={{
            className: isDark
              ? 'bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-slate-100'
              : 'bg-white/95 text-slate-900 backdrop-blur',
            elevation: 0,
          }}
          sx={{
            '& .MuiDrawer-paper': {
              width: drawerPaperWidth,
              boxSizing: 'border-box',
              borderRight: 1,
              borderColor: isDark ? 'rgba(148, 163, 184, 0.25)' : 'divider',
              boxShadow: isDark ? '0 10px 50px rgba(0,0,0,0.35)' : '0 20px 60px rgba(15,23,42,0.08)',
            },
          }}
        >
          {drawer}
        </Drawer>
      </Box>

      <Box
        component="main"
        className={`flex-1 transition-colors duration-300 ${isDark ? 'text-slate-100' : 'text-slate-900'}`}
        sx={{
          flexGrow: 1,
          display: 'flex',
          flexDirection: 'column',
          p: { xs: 2, md: 3 },
          width: { md: `calc(100% - ${drawerOffsetWidth}px)` },
          mt: 8,
          minHeight: { xs: 'calc(100vh - 64px)', md: 'calc(100vh - 64px)' },
          height: { xs: 'auto', md: 'calc(100vh - 64px)' },
          overflowX: 'hidden',
          overflowY: { xs: 'auto', md: 'hidden' },
        }}
      >
        <Suspense
          fallback={
            <Box sx={{ p: 2 }}>
              <Typography variant="body2" color="text.secondary">
                Loading…
              </Typography>
            </Box>
          }
        >
          <Box
            sx={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'auto',
            }}
          >
            <Routes>
              <Route path="/" element={<Navigate to={homePath} replace />} />
              <Route
                path="/dashboard"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.DashboardView}>
                    <DashboardPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/users"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.UsersManage}>
                    <UsersPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/users/trends"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.UsersManage}>
                    <UsersTrendsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/users/:id"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.UsersManage}>
                    <UserDetailPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/donations"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.DonationsManage}>
                    <DonationsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/donations/transactions"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.DonationsManage}>
                    <DonationsTransactionsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/donations/transactions/:id"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.DonationsManage}>
                    <DonationDetailPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/tickets"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.TicketsManage}>
                    <TicketsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/tickets/:id"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.TicketsManage}>
                    <TicketDetailPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/messages"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.MessagesManage}>
                    <MessagesPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/messages/:id"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.MessagesManage}>
                    <MessageDetailPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/proxies"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.ProxiesManage}>
                    <ProxiesPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/roles"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.RolesManage}>
                    <RolesPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/settings"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.SettingsManage}>
                    <SettingsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/devops"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.DevopsManage}>
                    <DevopsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/devops/slow-queries"
                element={
                  <RequirePermission permission={RBAC_PERMISSIONS.DevopsManage}>
                    <DevopsSlowQueriesPage />
                  </RequirePermission>
                }
              />
              <Route path="*" element={<Navigate to={homePath} replace />} />
            </Routes>
          </Box>
        </Suspense>
      </Box>
    </Box>
  );

  return (
    <CacheProvider value={cache}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {loading && !user ? (
          loader
        ) : isLoginRoute ? (
          user ? (
            <Navigate to={homePath} replace />
          ) : (
            <LoginPage />
          )
        ) : !user ? (
          <Navigate to="/login" state={{ from: redirectTarget }} replace />
        ) : (
          appShell
        )}
      </ThemeProvider>
    </CacheProvider>
  );
}

function RequirePermission({
  permission,
  children,
}: {
  permission?: RbacPermission | RbacPermission[];
  children: ReactNode;
}) {
  const { hasPermission } = useAuth();
  if (permission && !hasPermission(permission)) {
    return <ForbiddenView />;
  }
  return children;
}

function ForbiddenView() {
  const { t } = useTranslation();
  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      <Typography variant="h6" gutterBottom>
        {t('auth.forbiddenTitle')}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t('auth.forbiddenMessage')}
      </Typography>
    </Box>
  );
}

export default App;
