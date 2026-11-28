/** Cache only the public app shell/static assets, never Supabase responses. */
export async function prepareCruiseOfflineShell(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('caches' in window)) throw new Error('offline_unavailable');
  await navigator.serviceWorker.register('/cruise-sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  const cache = await caches.open('jd-cruise-shell-v1');
  const urls = new Set<string>(['/cruise']);
  for (const resource of performance.getEntriesByType('resource')) {
    const url = new URL(resource.name, window.location.origin);
    if (url.origin === window.location.origin && /^\/(?:_expo\/|assets\/(?:fonts|brand|node_modules)\/)/.test(url.pathname)
      && /\.(?:js|ttf|woff2?|otf|png|svg)(?:\?|$)/i.test(url.pathname)) urls.add(url.href);
  }
  const scripts = document.querySelectorAll<HTMLScriptElement>('script[src]');
  scripts.forEach(script => { if (script.src.startsWith(window.location.origin + '/')) urls.add(script.src); });
  await Promise.all([...urls].map(async url => {
    const response = await fetch(url, { cache: 'reload' });
    if (!response.ok) throw new Error('offline_download_failed');
    await cache.put(url, response);
  }));
}
