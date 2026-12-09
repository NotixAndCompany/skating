// Собирает docs/ для GitHub Pages из skating-plan.html (тот же файл публикуется на claude.ai).
// Кроме страницы кладёт то, что нужно для установки на телефон как приложение:
// manifest.webmanifest, sw.js (работа без интернета), иконки.
// Запуск: node build.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const DOCS = path.join(__dirname, 'docs');
const BG = [0x0d, 0x13, 0x18], ACCENT = [0x7e, 0xa2, 0xff], RED = [0xff, 0x7a, 0x80];

/* ---------- иконка: каток-кольцо и красно-синяя линия, как в шапке страницы ---------- */
function iconPixel(x, y) { // x, y в долях 0..1; возвращает цвет или null (фон)
  const dx = x - 0.5, dy = y - 0.45, r = Math.hypot(dx, dy);
  if (r > 0.205 && r < 0.27) return ACCENT;
  if (y > 0.725 && y < 0.765) {
    if (x > 0.27 && x < 0.42) return RED;
    if (x > 0.58 && x < 0.73) return ACCENT;
  }
  return null;
}
function crc32(buf) {
  let crc = 0xffffffff;
  for (const b of buf) { let c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function iconPng(size) {
  const SS = 4, row = size * 3 + 1, raw = Buffer.alloc(row * size);
  for (let y = 0; y < size; y++) {
    raw[y * row] = 0;
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const c = iconPixel((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size) || BG;
        acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
      }
      const o = y * row + 1 + x * 3;
      for (let k = 0; k < 3; k++) raw[o + k] = Math.round(acc[k] / (SS * SS));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2; // 8 бит, RGB
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#0d1318"/>' +
  '<circle cx="50" cy="45" r="23.75" fill="none" stroke="#7ea2ff" stroke-width="6.5"/>' +
  '<rect x="27" y="72.5" width="15" height="4" fill="#ff7a80"/><rect x="58" y="72.5" width="15" height="4" fill="#7ea2ff"/></svg>\n';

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
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }
  ]
};

// Версия кэша меняется вместе со страницей, поэтому после выкладки телефон подтянет новую версию.
const ver = crypto.createHash('sha1').update(out).digest('hex').slice(0, 10);
const sw = `// Работа без интернета. Собирается build.js, руками не править.
const CACHE='skating-${ver}';
const CORE=['./','index.html','manifest.webmanifest','icon.svg','icon-180.png','icon-192.png','icon-512.png'];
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
      fetch(req).then(r=>{put(req,r);if(!done){done=true;clearTimeout(t);resolve(r)}})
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
console.log('docs/ готов: index.html', out.length, 'байт, кэш', ver);
