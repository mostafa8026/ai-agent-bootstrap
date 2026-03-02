/// <reference types='vitest' />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { nxCopyAssetsPlugin } from '@nx/vite/plugins/nx-copy-assets.plugin';
import { resolve } from 'path';

const adminBase = '/area55/';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backendApiBase = env.VITE_BACKEND_URL || 'http://localhost:3000/api';
  const backendOrigin = backendApiBase.replace(/\/api\/?$/, '');

  return {
    // Keep dev server at / but allow routing under /area55 in the app.
    base: mode === 'production' ? adminBase : '/',
    root: import.meta.dirname,
    cacheDir: '../../node_modules/.vite/apps-admin',
    server: {
      port: 4400,
      host: '127.0.0.1',
      open: adminBase,
      proxy: {
        '/api': {
          target: backendOrigin,
          changeOrigin: true,
        },
        '/uploads': {
          target: backendOrigin,
          changeOrigin: true,
        },
      },
      fs: {
        // allow monorepo root for node_modules access (MUI DataGrid styles, etc.)
        allow: [resolve(__dirname, '../..')],
      },
      allowedHosts: ['decodl.local', '192.168.1.212'],
    },
    preview: {
      port: 4400,
      host: '127.0.0.1',
    },
    plugins: [react(), nxViteTsPaths(), nxCopyAssetsPlugin(['*.md'])],
    // Uncomment this if you are using workers.
    // worker: {
    //  plugins: [ nxViteTsPaths() ],
    // },
    build: {
      outDir: '../../dist/apps/admin',
      emptyOutDir: true,
      reportCompressedSize: true,
      commonjsOptions: {
        transformMixedEsModules: true,
      },
    },
    test: {
      name: 'admin',
      watch: false,
      globals: true,
      environment: 'jsdom',
      css: true,
      include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
      reporters: ['default'],
      coverage: {
        reportsDirectory: '../../coverage/apps/admin',
        provider: 'v8' as const,
      },
    },
  };
});
