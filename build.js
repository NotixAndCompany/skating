// Собирает docs/ для GitHub Pages из skating-plan.html (тот же файл публикуется на claude.ai).
// Кроме страницы кладёт то, что нужно для установки на телефон как приложение:
// manifest.webmanifest, sw.js (работа без интернета), иконки.
// Запуск: node build.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DOCS = path.join(__dirname, 'docs');
const { iconPng, iconMaskable, ICON_SVG } = require('./icon');

/* ---------- страница ---------- */
const src = fs.readFileSync(path.join(__dirname, 'skating-plan.html'), 'utf8');
const head = '<!doctype html><html lang="ru"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
  '<meta name="theme-color" content="#0d1318">' +
  '<link rel="manifest" href="manifest.webmanifest">' +
  '<link rel="icon" href="icon.svg" type="image/svg+xml">' +
  '<link rel="apple-touch-icon" href="icon-180.png">' +
  '<meta name="apple-mobile-web-app-capable" content="yes">' +
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">' +
  '<meta name="apple-mobile-web-app-title" content="Тренер">' +
  '<style>:root{color-scheme:dark;background:#0d1318;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}' +
  'body{margin:0;font:14px system-ui,-apple-system,"Segoe UI",sans-serif}img{max-width:100%}[hidden]{display:none!important}</style>' +
  '</head><body>';
const tail = '<script>if("serviceWorker" in navigator)addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));</script>';
const out = head + src + tail + '</body></html>\n';

const manifest = {
  name: 'Фигурное катание: тренер',
  short_name: 'Тренер',
  description: 'Планы тренировок, календарь, база упражнений и ученики',
  lang: 'ru',
  start_url: './',
  scope: './',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#0d1318',
  theme_color: '#0d1318',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }
  ]
};

// Версия кэша меняется вместе со страницей, поэтому после выкладки телефон подтянет новую версию.
const ver = crypto.createHash('sha1').update(out).digest('hex').slice(0, 10);
const sw = `// Работа без интернета. Собирается build.js, руками не править.
const CACHE='skating-${ver}';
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
  if(/(^|\\.)fonts\\.(googleapis|gstatic)\\.com$/.test(url.hostname)){
    e.respondWith(caches.match(req).then(r=>{const f=fetch(req).then(x=>put(req,x)).catch(()=>r);return r||f}));
  }
});
`;

fs.mkdirSync(DOCS, { recursive: true });
fs.writeFileSync(path.join(DOCS, 'index.html'), out);
fs.writeFileSync(path.join(DOCS, '.nojekyll'), '');
fs.writeFileSync(path.join(DOCS, 'manifest.webmanifest'), JSON.stringify(manifest, null, 1) + '\n');
fs.writeFileSync(path.join(DOCS, 'sw.js'), sw);
fs.writeFileSync(path.join(DOCS, 'icon.svg'), ICON_SVG);
for (const s of [180, 192, 512]) fs.writeFileSync(path.join(DOCS, `icon-${s}.png`), iconPng(s));
fs.writeFileSync(path.join(DOCS, 'icon-maskable-512.png'), iconMaskable(512));
console.log('docs/ готов: index.html', out.length, 'байт, кэш', ver);
