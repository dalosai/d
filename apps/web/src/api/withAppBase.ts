/**
 * Resolve a site-root path for links when the SPA is hosted under a Vite base (e.g. /d/).
 */
export function withAppBase(pathFromSiteRoot: string): string {
  const path = pathFromSiteRoot.startsWith('/') ? pathFromSiteRoot : `/${pathFromSiteRoot}`;
  const base = import.meta.env.BASE_URL;
  if (!base || base === '/') {
    return path;
  }
  const baseWithSlash = base.endsWith('/') ? base : `${base}/`;
  const relative = path.startsWith('/') ? path.slice(1) : path;
  return `${baseWithSlash}${relative}`.replace(/\/{2,}/g, '/');
}
