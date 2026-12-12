import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const apiTarget = 'http://127.0.0.1:3000';
const isDemoBuild = process.env.VITE_DEMO === '1';

export default defineConfig({
  base: isDemoBuild ? '/d/' : '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@cryptoarm/contracts': fileURLToPath(
        new URL('../../packages/contracts/src/index.ts', import.meta.url),
      ),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': apiTarget,
      '/health': apiTarget,
    },
  },
  preview: {
    port: 4173,
    proxy: isDemoBuild
      ? {}
      : {
          '/api': apiTarget,
          '/health': apiTarget,
        },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
  },
});
