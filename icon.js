// Иконка приложения: спираль вращения на тёмно-синем фоне. Рисуется без библиотек (чистый Node), с плавными краями.
// Слои для адаптивной иконки Android (передний план, фон, одноцветный) и обычные PNG для сайта, Windows и старых Android.
// Содержимое переднего плана укладывается в безопасный круг 66/108 адаптивной иконки, поэтому на Pixel его не обрезает и не уменьшает.
const zlib = require('zlib');

const MINT = [0x5f, 0xd0, 0xa0], BLUE = [0x7e, 0xa2, 0xff], WHITE = [255, 255, 255];
const BG_IN = [0x2a, 0x4d, 0x8a], BG_OUT = [0x0d, 0x16, 0x26];

/* спираль: от центра наружу, 1,85 оборота */
const TURNS = 1.85, R0 = 0.03, R1 = 0.262, W = 0.078, DOT = 0.058, A0 = -Math.PI * 0.62, N = 150;
const pts = [];
for (let i = 0; i <= N; i++) {
  const t = i / N, th = A0 + t * TURNS * 2 * Math.PI, r = R0 + (R1 - R0) * t;
  pts.push([0.5 + r * Math.cos(th), 0.5 + r * Math.sin(th), t]);
}
/* сетка для быстрого поиска ближайших отрезков */
const G = 32, grid = Array.from({ length: G * G }, () => []);
for (let i = 0; i < N; i++) {
  const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
  const lo = [Math.min(x0, x1) - W, Math.min(y0, y1) - W], hi = [Math.max(x0, x1) + W, Math.max(y0, y1) + W];
  for (let gy = Math.max(0, Math.floor(lo[1] * G)); gy <= Math.min(G - 1, Math.floor(hi[1] * G)); gy++)
    for (let gx = Math.max(0, Math.floor(lo[0] * G)); gx <= Math.min(G - 1, Math.floor(hi[0] * G)); gx++) grid[gy * G + gx].push(i);
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/* знак: возвращает [цвет, покрытие 0 или 1] */
function glyph(u, v) {
  if (u < 0 || v < 0 || u >= 1 || v >= 1) return null;
  const dx = u - pts[0][0], dy = v - pts[0][1];
  if (dx * dx + dy * dy < DOT * DOT) return WHITE;
  const cell = grid[Math.floor(v * G) * G + Math.floor(u * G)];
  let best = 1e9, bt = 0;
  for (const i of cell) {
    const [x0, y0, t0] = pts[i], [x1, y1, t1] = pts[i + 1];
    const ex = x1 - x0, ey = y1 - y0, l2 = ex * ex + ey * ey;
    let k = l2 ? ((u - x0) * ex + (v - y0) * ey) / l2 : 0; k = k < 0 ? 0 : k > 1 ? 1 : k;
    const px = x0 + ex * k - u, py = y0 + ey * k - v, d = px * px + py * py;
    if (d < best) { best = d; bt = t0 + (t1 - t0) * k; }
  }
  if (best > (W / 2) * (W / 2)) return null;
  return mix(BLUE, MINT, bt);
}
function background(x, y) {
  const d = Math.min(1, Math.hypot(x - 0.5, y - 0.4) / 0.78);
  return mix(BG_IN, BG_OUT, Math.pow(d, 0.85));
}
/* скруглённый квадрат: покрытие 1 внутри */
function inRound(x, y, rad) {
  const cx = Math.min(Math.max(x, rad), 1 - rad), cy = Math.min(Math.max(y, rad), 1 - rad);
  return Math.hypot(x - cx, y - cy) <= rad;
}

/* layer: full (фон + знак), fg (знак на прозрачном), bg (только фон), mono (белый знак на прозрачном).
   scale — во сколько раз увеличить знак; round — скруглить углы (альфа). */
function render(size, { layer = 'full', scale = 1.3, round = false } = {}) {
  const SS = 3, ch = layer === 'bg' || (layer === 'full' && !round) ? 3 : 4;
  const row = size * ch + 1, raw = Buffer.alloc(row * size);
  for (let y = 0; y < size; y++) {
    raw[y * row] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const fx = (x + (sx + 0.5) / SS) / size, fy = (y + (sy + 0.5) / SS) / size;
        let col = null, al = 0;
        const gl = layer === 'bg' ? null : glyph(0.5 + (fx - 0.5) / scale, 0.5 + (fy - 0.5) / scale);
        if (layer === 'bg') { col = background(fx, fy); al = 1; }
        else if (layer === 'fg') { if (gl) { col = gl; al = 1; } }
        else if (layer === 'mono') { if (gl) { col = WHITE; al = 1; } }
        else { col = gl || background(fx, fy); al = 1; }
        if (al && round && !inRound(fx, fy, 0.22)) al = 0;
        if (al) { r += col[0]; g += col[1]; b += col[2]; a += 1; }
      }
      const o = y * row + 1 + x * ch;
      if (ch === 3) { raw[o] = Math.round(r / (SS * SS)); raw[o + 1] = Math.round(g / (SS * SS)); raw[o + 2] = Math.round(b / (SS * SS)); }
      else { const n = a || 1; raw[o] = Math.round(r / n); raw[o + 1] = Math.round(g / n); raw[o + 2] = Math.round(b / n); raw[o + 3] = Math.round(255 * a / (SS * SS)); }
    }
  }
  return { raw, ch };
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
function png(size, opts) {
  const { raw, ch } = render(size, opts);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = ch === 4 ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const iconPng = (size, opts = {}) => png(size, { layer: 'full', scale: 1.3, ...opts });          // обычная иконка: знак крупно, весь квадрат
const iconMaskable = size => png(size, { layer: 'full', scale: 1.0 });                              // для масок системы: знак в безопасной зоне
const iconLayer = (size, layer) => png(size, { layer, scale: 1.0 });                                // слои адаптивной иконки Android

const f = n => n.toFixed(2);
const SPIRAL_D = pts.map(([x, y], i) => (i ? 'L' : 'M') + f(0.5 * 100 + (x - 0.5) * 130) + ' ' + f(0.5 * 100 + (y - 0.5) * 130)).join('');
const ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>' +
  '<radialGradient id="b" cx=".5" cy=".4" r=".78"><stop offset="0" stop-color="#2a4d8a"/><stop offset="1" stop-color="#0d1626"/></radialGradient>' +
  '<linearGradient id="s" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#7ea2ff"/><stop offset="1" stop-color="#5fd0a0"/></linearGradient></defs>' +
  '<rect width="100" height="100" rx="22" fill="url(#b)"/>' +
  `<path d="${SPIRAL_D}" fill="none" stroke="url(#s)" stroke-width="${f(W * 130)}" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<circle cx="${f(pts[0][0] * 100 + (pts[0][0] - 0.5) * 30)}" cy="${f(pts[0][1] * 100 + (pts[0][1] - 0.5) * 30)}" r="${f(DOT * 130)}" fill="#fff"/></svg>\n`;

// ICO для Windows: внутри PNG 256×256 с прозрачными скруглёнными углами (так умеют Windows Vista и новее)
function iconIco(size = 256) {
  const p = iconPng(size, { round: true }), h = Buffer.alloc(22);
  h.writeUInt16LE(0, 0); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4);
  h[6] = size >= 256 ? 0 : size; h[7] = size >= 256 ? 0 : size; h[8] = 0; h[9] = 0;
  h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(p.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, p]);
}

module.exports = { iconPng, iconMaskable, iconLayer, iconIco, ICON_SVG };
