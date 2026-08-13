// 生成 PWA 图标(纯 node,无依赖):木质底 + 黑棋子
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

function crcTable() {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c;
  }
  return table;
}
const CRC = crcTable();

function crc32(buf) {
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ CRC[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function renderIcon(size) {
  const S = 4;
  const W = size * S, H = size * S;
  const buf = Buffer.alloc(W * H * 4);
  const cx = W / 2, cy = H / 2;
  const radius = W * 0.36;

  // 木质渐变底(对角线)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = (x + y) / (W + H);
      const i = (y * W + x) * 4;
      buf[i] = Math.round(239 - t * 15);
      buf[i + 1] = Math.round(197 - t * 24);
      buf[i + 2] = Math.round(139 - t * 20);
      buf[i + 3] = 255;
    }
  }

  // 黑棋子(带高光的径向渐变 + 软边)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
      const alpha = Math.min(1, Math.max(0, (radius - d) / (S * 2) + 0.5));
      if (alpha <= 0) continue;
      const hx = x - (cx - radius * 0.35);
      const hy = y - (cy - radius * 0.4);
      const light = Math.max(0, 1 - Math.sqrt(hx * hx + hy * hy) / (radius * 1.5));
      const stone = 10 + 90 * light;
      const i = (y * W + x) * 4;
      buf[i] = Math.round(buf[i] * (1 - alpha) + stone * alpha);
      buf[i + 1] = Math.round(buf[i + 1] * (1 - alpha) + stone * alpha);
      buf[i + 2] = Math.round(buf[i + 2] * (1 - alpha) + stone * alpha);
    }
  }

  // 4x 盒式降采样
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const i = ((y * S + sy) * W + (x * S + sx)) * 4;
          r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
        }
      }
      const n = S * S;
      const o = (y * size + x) * 4;
      out[o] = Math.round(r / n);
      out[o + 1] = Math.round(g / n);
      out[o + 2] = Math.round(b / n);
      out[o + 3] = 255;
    }
  }
  return encodePNG(size, size, out);
}

const outDir = path.join(__dirname, '..', 'icons');
fs.mkdirSync(outDir, { recursive: true });

for (const [name, size] of [['icon-512.png', 512], ['icon-192.png', 192], ['apple-touch-icon.png', 180]]) {
  fs.writeFileSync(path.join(outDir, name), renderIcon(size));
  console.log('wrote', name, size + 'x' + size);
}
