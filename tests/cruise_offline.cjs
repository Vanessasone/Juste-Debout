const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const values = new Map();
const storage = { getItem: async k => values.get(k) ?? null, setItem: async (k,v) => values.set(k,v), removeItem: async k => values.delete(k) };
const exportsObject = {};
const source = ts.transpileModule(fs.readFileSync('src/lib/cruise.ts','utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
vm.runInNewContext(source, { exports: exportsObject, require: name => name.includes('async-storage') ? storage : { supabase: {} }, Date, Intl, JSON, String, Array, RegExp });
const lib = exportsObject;
(async () => {
  const snapshot = { savedAt: new Date().toISOString(), editions: [{id:'a',published:true},{id:'draft-edition',published:false}], content: [{id:'published',edition_id:'a',published:true},{id:'draft',edition_id:'a',published:false},{id:'hidden-edition',edition_id:'draft-edition',published:true}] };
  await lib.saveCruiseOffline('member-a',snapshot);
  const cached = await lib.getOfflineCruise('member-a');
  assert.deepEqual(JSON.parse(JSON.stringify(cached.content)).map(c=>c.id),['published']);
  assert.equal(cached.editions.length,1);
  assert.equal(await lib.getOfflineCruise('member-b'),null,'Other accounts cannot load a cached trip');
  await lib.saveCruiseChoices('member-a','a',{favorites:['event'],checklist:['0']});
  assert.equal((await lib.getCruiseChoices('member-a','a')).favorites[0],'event');
  assert.equal((await lib.getCruiseChoices('member-b','a')).favorites.length,0);
  assert.equal((await lib.getCruiseChoices('member-a','other')).favorites.length,0);
  await lib.saveCruiseOffline('expired',{...snapshot,savedAt:new Date(Date.now()-15*86400000).toISOString()});
  assert.equal(await lib.getOfflineCruise('expired'),null);
  assert.equal(lib.isCruiseNetworkError({message:'TypeError: Failed to fetch'}),true);
  assert.equal(lib.isCruiseNetworkError({message:'permission denied for table cruise_content'}),false,'Permission failures must never use offline fallback');
  await lib.clearOfflineCruise('member-a');
  assert.equal(await lib.getOfflineCruise('member-a'),null);
  assert.match(lib.cruiseDate('2026-12-06T17:00:00Z','America/Sao_Paulo','fr'),/14:00/);
  const handlers = {};
  vm.runInNewContext(fs.readFileSync('public/cruise-sw.js','utf8'),{self:{location:{origin:'https://justedeboutapp.com'},addEventListener:(name,fn)=>{handlers[name]=fn;}},URL});
  let intercepted=false;
  handlers.fetch({request:{url:'https://ednymjqqcfrmpawebgrt.supabase.co/rest/v1/cruise_memberships',method:'GET'},respondWith:()=>{intercepted=true;}});
  assert.equal(intercepted,false,'The worker must never cache private API responses');
  handlers.fetch({request:{url:'https://justedeboutapp.com/billetterie',method:'GET',mode:'navigate'},respondWith:()=>{intercepted=true;}});
  assert.equal(intercepted,false,'Ticketing navigation must remain outside the Cruise worker');
  const offlineExports = {};
  const swCache = new Map();
  const shellHtml = '<script src="/_expo/static/entry.js"></script>';
  const appOrigin = 'https://justedeboutapp.com';
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/cruiseOffline.ts','utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    exports: offlineExports, require: () => lib, URL, Response, AbortController,
    window: { location: { origin: appOrigin }, caches: {}, setTimeout, clearTimeout },
    navigator: { onLine: true, serviceWorker: { register: async () => {}, ready: Promise.resolve({active:true}) } },
    document: { querySelectorAll: () => [] },
    DOMParser: class { parseFromString() { return { querySelectorAll: () => [{getAttribute: () => '/_expo/static/entry.js'}] }; } },
    performance: { getEntriesByType: () => [{name: appOrigin+'/assets/fonts/missing.ttf'}] },
    caches: { open: async () => ({ put: async (url, value) => swCache.set(url,value) }) },
    fetch: async url => url === '/cruise' ? new Response(shellHtml,{ headers:{ 'content-type':'text/html' } })
      : url.endsWith('.js') ? new Response('boot()', { headers:{ 'content-type':'application/javascript' } })
      : new Response('', { status:404 }),
  });
  await offlineExports.prepareCruiseOfflineShell();
  assert.ok(swCache.has('/cruise'), 'A missing font must not prevent saving the shell');
  assert.ok(swCache.has(appOrigin+'/_expo/static/entry.js'), 'The entry bundle must come from the downloaded HTML');
  const fileEdition = {id:'a',published:true,title:'Cruise',timezone:'America/Sao_Paulo'};
  const makeItem = (title, segment, published = true, edition_id = 'a') => ({ title, kind:'schedule', segment, published, edition_id, starts_at:'2026-12-06T17:00:00Z' });
  const file = offlineExports.cruiseOfflineText({ ...snapshot, content: [
    makeItem('Visible Terre','land'),makeItem('Hidden Mer','sea'),makeItem('Hidden draft','land',false),makeItem('Hidden edition','land',true,'b'),
  ] },fileEdition,'land','fr');
  assert.match(file,/Visible Terre/);
  assert.match(file,/14:00/);
  assert.doesNotMatch(file,/Hidden/,'The downloaded file contains only the selected authorised segment and published edition');
  console.log('PASS: offline content filtering, account and edition isolation, expiry, preferences, permission errors, logout, timezone, API and ticketing exclusion');
})().catch(error=>{console.error(error);process.exit(1);});
