// Иконка приложения: фигурный конёк на тёмном фоне. Рисуется без библиотек (чистый Node), с плавными краями.
// Слои для адаптивной иконки Android (передний план, фон, одноцветный) и обычные PNG для сайта, Windows и старых Android.
// Фигуры заданы в координатах 100×100 (как в SVG), знак по центру: в layer fg/mono он уменьшен до безопасной зоны адаптивной иконки.
const zlib = require('zlib');

const WHITE = [0xe8, 0xee, 0xf5], BLUE = [0x7e, 0xa2, 0xff], GRAY = [0xaa, 0xb7, 0xc6], DARK = [0x0d, 0x13, 0x18];
const BG = DARK, MONO = [255, 255, 255];

/* фигуры в порядке рисования: fill — заливка контура, stroke — линия с круглыми концами, circle — точка */
const SHAPES = [
  { t: 'fill', c: WHITE, d: 'M27 11 L50 11 C52.5 19 52.5 28 51 36 C51 44 55 48 62 50 C70 52.5 78 54 82 58 C86 62 85 67 81 68 L34 68 C28 66 24.5 58 25.5 50 C26 41 29.5 35 28.5 25 C28 19 27 15 27 11 Z' },
  { t: 'stroke', c: BLUE, w: 5.5, d: 'M27 11 L50 11' },
  { t: 'stroke', c: GRAY, w: 1.5, d: 'M50 12 C53 19 53 28 51.5 36' },
  { t: 'stroke', c: DARK, w: 1.2, d: 'M43 25 L48.5 25 M43.5 31 L49.5 31 M44 37 L50.5 37 M48 43 L56 45' },
  ...[[43, 25], [48.5, 25], [43.5, 31], [49.5, 31], [44, 37], [50.5, 37], [48, 43], [56, 45]].map(([x, y]) => ({ t: 'circle', c: DARK, x, y, r: 1.3 })),
  { t: 'stroke', c: GRAY, w: 1.2, d: 'M70 54.5 C74 56 78 58 81 61' },
  { t: 'stroke', c: BLUE, w: 3, d: 'M30 68.5 H81' },
  { t: 'fill', c: BLUE, d: 'M30 70 H43 L41.5 75 H31.5 Z' },
  { t: 'fill', c: BLUE, d: 'M63 70 H79 L77 73.5 H63 Z' },
  { t: 'fill', c: BLUE, d: 'M34 75 H38 V81 H34 Z' },
  { t: 'fill', c: BLUE, d: 'M66 73.5 H70.5 L71.5 81 H67 Z' },
  { t: 'stroke', c: BLUE, w: 3.6, d: 'M22 79 C24 82.5 27 82.5 30 82.5 H75 C82 82.5 87 79 89 73' }
];
const CX = 55.5, CY = 47; // центр знака в этих координатах

/* разбор пути (M L H V C Z, абсолютные) в ломаные */
function flatten(d) {
  const tok = d.match(/[MLHVCZ]|-?\d*\.?\d+/g), subs = [];
  let cur = null, x = 0, y = 0, i = 0;
  const num = () => parseFloat(tok[i++]);
  while (i < tok.length) {
    const c = tok[i++];
    if (c === 'M') { x = num(); y = num(); cur = [[x, y]]; subs.push(cur); }
    else if (c === 'L') { x = num(); y = num(); cur.push([x, y]); }
    else if (c === 'H') { x = num(); cur.push([x, y]); }
    else if (c === 'V') { y = num(); cur.push([x, y]); }
    else if (c === 'C') {
      const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x3 = num(), y3 = num();
      for (let k = 1; k <= 24; k++) {
        const t = k / 24, m = 1 - t;
        cur.push([m * m * m * x + 3 * m * m * t * x1 + 3 * m * t * t * x2 + t * t * t * x3,
                  m * m * m * y + 3 * m * m * t * y1 + 3 * m * t * t * y2 + t * t * t * y3]);
      }
      x = x3; y = y3;
    } else if (c === 'Z') { cur.push(cur[0].slice()); }
  }
  return subs;
}
for (const sh of SHAPES) {
  if (sh.t === 'circle') { sh.box = [sh.x - sh.r, sh.y - sh.r, sh.x + sh.r, sh.y + sh.r]; continue; }
  sh.subs = flatten(sh.d);
  const pad = sh.t === 'stroke' ? sh.w / 2 : 0, all = sh.subs.flat();
  sh.box = [Math.min(...all.map(p => p[0])) - pad, Math.min(...all.map(p => p[1])) - pad,
            Math.max(...all.map(p => p[0])) + pad, Math.max(...all.map(p => p[1])) + pad];
}
function inPoly(x, y, pts) {
  let ins = false;
  for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
    const [xa, ya] = pts[a], [xb, yb] = pts[b];
    if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) ins = !ins;
  }
  return ins;
}
function nearSeg(x, y, pts, r2) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], ex = x1 - x0, ey = y1 - y0, l2 = ex * ex + ey * ey;
    let k = l2 ? ((x - x0) * ex + (y - y0) * ey) / l2 : 0; k = k < 0 ? 0 : k > 1 ? 1 : k;
    const px = x0 + ex * k - x, py = y0 + ey * k - y;
    if (px * px + py * py <= r2) return true;
  }
  return false;
}
/* знак: цвет в точке (координаты 100×100) или null */
function glyph(x, y) {
  for (let n = SHAPES.length - 1; n >= 0; n--) {
    const sh = SHAPES[n], b = sh.box;
    if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
    if (sh.t === 'circle') { if ((x - sh.x) ** 2 + (y - sh.y) ** 2 <= sh.r * sh.r) return sh.c; }
    else if (sh.t === 'fill') { if (sh.subs.some(p => inPoly(x, y, p))) return sh.c; }
    else if (sh.subs.some(p => nearSeg(x, y, p, (sh.w / 2) ** 2))) return sh.c;
  }
  return null;
}
/* скруглённый квадрат: покрытие 1 внутри */
function inRound(x, y, rad) {
  const cx = Math.min(Math.max(x, rad), 1 - rad), cy = Math.min(Math.max(y, rad), 1 - rad);
  return Math.hypot(x - cx, y - cy) <= rad;
}

/* layer: full (фон + знак), fg (знак на прозрачном), bg (только фон), mono (белый знак на прозрачном).
   scale — размер знака (1 = как в SVG); round — скруглить углы (альфа). */
function render(size, { layer = 'full', scale = 1, round = false } = {}) {
  const SS = 3, ch = layer === 'bg' || (layer === 'full' && !round) ? 3 : 4;
  const row = size * ch + 1, raw = Buffer.alloc(row * size);
  for (let y = 0; y < size; y++) {
    raw[y * row] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const fx = (x + (sx + 0.5) / SS) / size, fy = (y + (sy + 0.5) / SS) / size;
        let col = null, al = 0;
        const gl = layer === 'bg' ? null : glyph((fx - 0.5) * 100 / scale + CX, (fy - 0.5) * 100 / scale + CY);
        if (layer === 'bg') { col = BG; al = 1; }
        else if (layer === 'fg') { if (gl) { col = gl; al = 1; } }
        else if (layer === 'mono') { if (gl) { col = MONO; al = 1; } }
        else { col = gl || BG; al = 1; }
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

const iconPng = (size, opts = {}) => png(size, { layer: 'full', scale: 1, ...opts });          // обычная иконка: весь квадрат
const iconMaskable = size => png(size, { layer: 'full', scale: 0.82 });                             // для масок системы: знак в безопасной зоне
const iconLayer = (size, layer) => png(size, { layer, scale: 0.68 });                               // слои адаптивной иконки Android: знак внутри круга 66/108

const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
const el = sh => sh.t === 'circle' ? `<circle cx="${sh.x}" cy="${sh.y}" r="${sh.r}" fill="${hex(sh.c)}"/>`
  : sh.t === 'fill' ? `<path d="${sh.d}" fill="${hex(sh.c)}"/>`
  : `<path d="${sh.d}" fill="none" stroke="${hex(sh.c)}" stroke-width="${sh.w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="' + hex(BG) + '"/>' +
  `<g transform="translate(${50 - CX} ${50 - CY})">` + SHAPES.map(el).join('') + '</g></svg>\n';

// ICO для Windows: внутри PNG 256×256 с прозрачными скруглёнными углами (так умеют Windows Vista и новее)
function iconIco(size = 256) {
  const p = iconPng(size, { round: true }), h = Buffer.alloc(22);
  h.writeUInt16LE(0, 0); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4);
  h[6] = size >= 256 ? 0 : size; h[7] = size >= 256 ? 0 : size; h[8] = 0; h[9] = 0;
  h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(p.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, p]);
}

module.exports = { iconPng, iconMaskable, iconLayer, iconIco, ICON_SVG };
