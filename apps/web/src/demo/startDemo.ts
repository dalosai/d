import { setupWorker } from 'msw/browser';
import { demoHandlers } from './handlers';

export async function startDemoMocks(): Promise<void> {
  const worker = setupWorker(...demoHandlers);
  const base = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  await worker.start({
    serviceWorker: {
      url: `${base}mockServiceWorker.js`,
    },
    onUnhandledRequest: 'bypass',
    quiet: true,
  });
}
