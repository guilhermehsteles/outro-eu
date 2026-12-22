// Guarda o app inteiro no aparelho para abrir sem internet. Mude VERSION a cada publicação:
// é isso que faz os celulares baixarem os arquivos novos (valem na abertura seguinte).
const VERSION='1';
const CACHE='outro-eu-app-'+VERSION;
const FILES=['./','style.css','app.js','store.js','backup.js','manifest.webmanifest','icons/icon.svg','icons/icon-192.png','icons/icon-512.png','icons/maskable-512.png','fonts/manrope-latin-wght-normal.woff2','fonts/manrope-latin-ext-wght-normal.woff2'];

self.addEventListener('install',e=>{
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))));
});
self.addEventListener('activate',e=>{
  e.waitUntil((async()=>{
    for(const k of await caches.keys())if(k.startsWith('outro-eu-app-')&&k!==CACHE)await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith((async()=>{
    const c=await caches.open(CACHE);
    const hit=await c.match(e.request.mode==='navigate'?'./':e.request,{ignoreSearch:true});
    return hit||fetch(e.request);
  })());
});
