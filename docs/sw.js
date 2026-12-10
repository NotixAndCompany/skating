// Работа без интернета. Собирается build.js, руками не править.
const CACHE='skating-4d7f619726';
const CORE=['./','index.html','manifest.webmanifest','icon.svg','icon-180.png','icon-192.png','icon-512.png','icon-maskable-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('skating-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
const put=(req,res)=>{if(res&&res.ok){const c=res.clone();caches.open(CACHE).then(x=>x.put(req,c))}return res};
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin===location.origin){
    // Сначала сеть (свежая версия), но не дольше 4 секунд: на катке интернет бывает слабый.
    const cached=()=>caches.match(req,{ignoreSearch:true}).then(r=>r||caches.match('index.html'));
    e.respondWith(new Promise(resolve=>{
      let done=false;const t=setTimeout(()=>cached().then(r=>{if(r&&!done){done=true;resolve(r)}}),4000);
      fetch(req,{cache:'no-cache'}).then(r=>{put(req,r);if(!done){done=true;clearTimeout(t);resolve(r)}})
        .catch(()=>cached().then(r=>{if(!done){done=true;clearTimeout(t);resolve(r||Response.error())}}));
    }));
    return;
  }
  if(/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)){
    e.respondWith(caches.match(req).then(r=>{const f=fetch(req).then(x=>put(req,x)).catch(()=>r);return r||f}));
  }
});
