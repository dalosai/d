/** True when the app is built or run as the GitHub Pages in-browser demo. */
export function isDemoMode(): boolean {
  return import.meta.env.VITE_DEMO === '1';
}
