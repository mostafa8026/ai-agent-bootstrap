import { StrictMode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import * as ReactDOM from 'react-dom/client';
import './i18n';
import App from './app/app';
import './styles.css';
import { AuthProvider } from './app/auth/AuthProvider';
import { resolveRouterBasename } from './app/shared/admin-base';

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);

const routerBase = resolveRouterBasename();

root.render(
  <StrictMode>
    <BrowserRouter basename={routerBase}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);
