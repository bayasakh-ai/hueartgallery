/*
  Tells the gallery's visit counter (worker/stats.ts) that a page was viewed.
  Sent in the background with sendBeacon, so it never slows the page down;
  no cookies, and nothing about the visitor is stored but a daily-changing
  code. Not sent while developing on localhost.
*/
let last = '';

export function reportVisit(path: string): void {
  if (path === last) return; // the same page again (e.g. a re-render)
  last = path;
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') return;
  try {
    const body = new Blob([JSON.stringify({ path })], { type: 'application/json' });
    if (!navigator.sendBeacon?.('/api/v1/visit', body)) {
      void fetch('/api/v1/visit', { method: 'POST', body, keepalive: true }).catch(() => {});
    }
  } catch {
    // counting must never break the site
  }
}
