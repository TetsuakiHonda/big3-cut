// Generates PNG app icons (no dependencies): node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../public/', import.meta.url));
mkdirSync(out, { recursive: true });

const BG = [10, 10, 11];
const LIME = [198, 255, 61];
const GRAY = [138, 138, 147];

// shapes in a 100x100 design space: [x, y, w, h, color]
const shapes = [
  [12, 48, 76, 4, GRAY],      // bar
  [22, 30, 7, 40, LIME],      // left big plate
  [30, 36, 5, 28, LIME],      // left small plate
  [71, 30, 7, 40, LIME],      // right big plate
  [65, 36, 5, 28, LIME],      // right small plate
];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size * 100, v = (y + 0.5) / size * 100;
      let col = BG;
      for (const [sx, sy, w, h, c] of shapes) if (u >= sx && u < sx + w && v >= sy && v < sy + h) col = c;
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = col[0]; raw[o + 1] = col[1]; raw[o + 2] = col[2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

writeFileSync(out + 'apple-touch-icon.png', png(180));
writeFileSync(out + 'icon-192.png', png(192));
writeFileSync(out + 'icon-512.png', png(512));
const rects = shapes.map(([x, y, w, h, c]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="rgb(${c.join(',')})"/>`).join('');
writeFileSync(out + 'favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="#0A0A0B"/>${rects}</svg>`);
console.log('icons written to public/');
