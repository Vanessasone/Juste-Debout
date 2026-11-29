import { cruiseDate, type CruiseEdition, type CruiseSegment, type CruiseSnapshot } from './cruise';

/** Cache only the public app shell/static assets, never Supabase responses. */
export async function prepareCruiseOfflineShell(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('caches' in window)) throw new Error('offline_unavailable');
  if (!navigator.onLine) throw new Error('offline_download_failed');
  const controller = new AbortController();
  const deadline = window.setTimeout(() => controller.abort(), 12000);
  try {
    await Promise.race([
      installCruiseShell(controller.signal),
      new Promise<never>((_, reject) => controller.signal.addEventListener('abort',
        () => reject(new Error('offline_download_timeout')), { once: true })),
    ]);
  } finally { window.clearTimeout(deadline); }
}

async function installCruiseShell(signal: AbortSignal): Promise<void> {
  await navigator.serviceWorker.register('/cruise-sw.js', { scope: '/' });
  const worker = await navigator.serviceWorker.ready;
  if (!worker.active) throw new Error('offline_unavailable');
  const cache = await caches.open('jd-cruise-shell-v1');
  const origin = window.location.origin;
  const shell = await fetch('/cruise', { cache: 'reload', signal });
  if (!shell.ok || !shell.headers.get('content-type')?.includes('text/html')) throw new Error('offline_download_failed');
  const documentForShell = new DOMParser().parseFromString(await shell.clone().text(), 'text/html');
  const scripts = new Set<string>();
  const extras = new Set<string>();
  function collectScript(src: string) {
    const url = new URL(src, origin);
    if (url.origin === origin && url.pathname.startsWith('/_expo/')) scripts.add(url.href);
  }
  documentForShell.querySelectorAll('script[src]').forEach(el => collectScript(el.getAttribute('src')!));
  if (!scripts.size) throw new Error('offline_download_failed');
  document.querySelectorAll('script[src]').forEach(el => collectScript(el.getAttribute('src')!));
  for (const resource of performance.getEntriesByType('resource')) {
    const url = new URL(resource.name, origin);
    if (url.origin === origin && /^\/(?:_expo\/|assets\/)/.test(url.pathname)
      && /\.(?:js|ttf|woff2?|otf|png|svg|jpe?g|webp|css)$/i.test(url.pathname)) extras.add(url.href);
  }
  async function save(url: string) {
    const response = await fetch(url, { cache: 'reload', signal });
    if (!response.ok || (scripts.has(url) && !/javascript|ecmascript/i.test(response.headers.get('content-type') ?? ''))) throw new Error('offline_download_failed');
    await cache.put(url, response);
  }
  await Promise.all([...scripts].map(save));
  await cache.put('/cruise', shell);
  await Promise.allSettled([...extras].filter(url => !scripts.has(url)).map(save));
}

export function cruiseOfflineText(snapshot: CruiseSnapshot, edition: CruiseEdition, segment: CruiseSegment, language: 'fr' | 'en') {
  const fr = language === 'fr';
  if (!edition.published) throw new Error('offline_unavailable');
  const labels = fr
    ? { journey: 'Mon voyage', schedule: 'Programme', practical: 'Infos pratiques', announcement: 'Annonces' }
    : { journey: 'My trip', schedule: 'Programme', practical: 'Practical information', announcement: 'Announcements' };
  const allowed = snapshot.content.filter(item => item.published && item.edition_id === edition.id &&
    (segment === 'both' || item.segment === 'both' || item.segment === segment));
  return [
    edition.title,
    fr ? 'Copie hors connexion — horaires et lieux susceptibles de changer.' : 'Offline copy — times and venues may change.',
    `${fr ? 'Dernière mise à jour' : 'Last updated'} : ${cruiseDate(snapshot.savedAt, edition.timezone, language)} (${edition.timezone})`,
    ...(Object.keys(labels) as (keyof typeof labels)[]).flatMap(kind => {
      const rows = allowed.filter(item => item.kind === kind);
      if (kind === 'schedule') rows.sort((a,b) => (a.starts_at ?? '').localeCompare(b.starts_at ?? ''));
      return rows.length ? ['', labels[kind].toUpperCase(), ...rows.flatMap(item => [
        '', fr ? item.title : item.title_en || item.title,
        item.starts_at ? cruiseDate(item.starts_at, edition.timezone, language) +
          (item.ends_at ? ` — ${cruiseDate(item.ends_at, edition.timezone, language)}` : '') : '',
        item.location, fr ? item.body : item.body_en || item.body,
      ])] : [];
    }),
  ].join('\n');
}

export function downloadCruiseOfflineFile(content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'juste-debout-cruise-programme.txt';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
