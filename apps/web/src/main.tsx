import '@fontsource/pt-sans/cyrillic-400.css';
import '@fontsource/pt-sans/cyrillic-700.css';
import '@fontsource/pt-sans/latin-400.css';
import '@fontsource/pt-sans/latin-700.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { AuthProvider } from './auth/AuthProvider';
import { isDemoMode } from './demo/isDemoMode';
import { ThemeProvider } from './theme/ThemeProvider';
import './i18n';
import './styles/index.css';

function routerBasename(): string | undefined {
  const base = import.meta.env.BASE_URL;
  if (base === '/' || base === '') {
    return undefined;
  }
  return base.replace(/\/$/, '');
}

function registerAppServiceWorker() {
  if (isDemoMode() || !('serviceWorker' in navigator)) {
    return;
  }
  const swUrl = `${import.meta.env.BASE_URL}sw.js`;
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(swUrl).catch(() => {
      /* PWA install remains optional if registration fails */
    });
  });
}

async function bootstrap() {
  if (isDemoMode()) {
    const { startDemoMocks } = await import('./demo/startDemo');
    await startDemoMocks();
  } else {
    registerAppServiceWorker();
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ThemeProvider>
        <BrowserRouter basename={routerBasename()}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </BrowserRouter>
      </ThemeProvider>
    </StrictMode>,
  );
}

void bootstrap();
