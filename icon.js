// Иконка приложения: каток-кольцо и красно-синяя линия, как в шапке страницы. Используют build.js и сборка приложений.
const zlib = require('zlib');

const BG = [0x0d, 0x13, 0x18], ACCENT = [0x7e, 0xa2, 0xff], RED = [0xff, 0x7a, 0x80];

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

// ICO для Windows: внутри PNG 256×256 (так умеют Windows Vista и новее)
function iconIco(size = 256) {
  const png = iconPng(size), h = Buffer.alloc(22);
  h.writeUInt16LE(0, 0); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4);
  h[6] = size >= 256 ? 0 : size; h[7] = size >= 256 ? 0 : size; h[8] = 0; h[9] = 0;
  h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, png]);
}

module.exports = { iconPng, iconIco, ICON_SVG };
