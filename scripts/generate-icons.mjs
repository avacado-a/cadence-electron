import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const BUILD_DIR = path.resolve(process.cwd(), 'build');

// CRC32 table for valid PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter type 0 (None)
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - r;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// 5-bar Cadence waveform geometry in normalized [-1, 1] icon coordinates
const BARS = [
  { x: -0.44, h: 0.24 },
  { x: -0.22, h: 0.44 },
  { x: 0.0, h: 0.62 },
  { x: 0.22, h: 0.40 },
  { x: 0.44, h: 0.26 },
];

function sampleCadencePixel(nx, ny) {
  // Outer rounded squircle container
  const outerDist = sdRoundedBox(nx, ny, 0.90, 0.90, 0.26);
  if (outerDist > 0.025) {
    return [0, 0, 0, 0];
  }
  const outerAlpha = clamp(0.5 - outerDist / 0.02, 0, 1);

  // Obsidian background with deep radial violet glow
  const rCenter = Math.hypot(nx * 0.95, (ny + 0.08) * 1.05);
  const glow = Math.exp(-rCenter * rCenter * 2.6);
  const topHighlight = clamp(1 - (ny + 0.95) * 0.75, 0, 1) * 0.10;

  let r = lerp(12, 34, glow) + topHighlight * 45;
  let g = lerp(11, 26, glow) + topHighlight * 40;
  let b = lerp(20, 66, glow) + topHighlight * 85;

  // Subtle ambient halo behind the waveform bars
  const haloDist = Math.hypot(nx * 1.15, ny * 1.35);
  const halo = Math.exp(-haloDist * haloDist * 5.2) * 0.34;
  r += 116 * halo;
  g += 102 * halo;
  b += 255 * halo;

  // Subtle inner rim stroke along the squircle edge
  const rim = clamp(1 - Math.abs(outerDist + 0.018) / 0.018, 0, 1);
  const rimTint = lerp(0.10, 0.28, clamp(0.5 - ny * 0.5, 0, 1));
  r = lerp(r, 185, rim * rimTint);
  g = lerp(g, 210, rim * rimTint);
  b = lerp(b, 255, rim * rimTint);

  // 5 vertical rounded waveform bars
  let minBarDist = 1e9;
  for (const bar of BARS) {
    const d = sdRoundedBox(nx - bar.x, ny, 0.068, bar.h * 0.72, 0.068);
    if (d < minBarDist) minBarDist = d;
  }

  if (minBarDist < 0.03) {
    const barAlpha = clamp(0.5 - minBarDist / 0.022, 0, 1);
    // Diagonal violet (#9080FF) -> sky (#73B6FF) -> cyan (#87EDFF) gradient
    const t = clamp((nx + 0.55) / 1.10 * 0.65 + (0.5 - ny * 0.5) * 0.35, 0, 1);
    let br;
    let bg;
    let bb;
    if (t < 0.55) {
      const k = t / 0.55;
      br = lerp(144, 120, k);
      bg = lerp(128, 178, k);
      bb = lerp(255, 255, k);
    } else {
      const k = (t - 0.55) / 0.45;
      br = lerp(120, 135, k);
      bg = lerp(178, 237, k);
      bb = lerp(255, 255, k);
    }
    // Crisp specular sheen near center of each bar
    const sheen = clamp(1 - (ny + 0.55) * 0.9, 0, 1) * 0.16;
    br = clamp(br + sheen * 255, 0, 255);
    bg = clamp(bg + sheen * 255, 0, 255);
    bb = clamp(bb + sheen * 255, 0, 255);

    r = lerp(r, br, barAlpha);
    g = lerp(g, bg, barAlpha);
    b = lerp(b, bb, barAlpha);
  }

  return [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255), outerAlpha * 255];
}

function renderIconPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const ss = size <= 48 ? 4 : 3;
  const invTotal = 1 / (ss * ss);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy += 1) {
        for (let sx = 0; sx < ss; sx += 1) {
          const px = x + (sx + 0.5) / ss;
          const py = y + (sy + 0.5) / ss;
          const nx = (px / size) * 2 - 1;
          const ny = (py / size) * 2 - 1;
          const [sr, sg, sb, sa] = sampleCadencePixel(nx, ny);
          const w = sa / 255;
          r += sr * w;
          g += sg * w;
          b += sb * w;
          a += sa;
        }
      }
      const alpha = a * invTotal;
      const idx = (y * size + x) * 4;
      if (alpha > 0.5) {
        const unpremul = 255 / alpha;
        rgba[idx] = Math.round(clamp(r * invTotal * unpremul, 0, 255));
        rgba[idx + 1] = Math.round(clamp(g * invTotal * unpremul, 0, 255));
        rgba[idx + 2] = Math.round(clamp(b * invTotal * unpremul, 0, 255));
        rgba[idx + 3] = Math.round(clamp(alpha, 0, 255));
      } else {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      }
    }
  }

  return encodePng(size, size, rgba);
}

// Pack multiple PNG frames into a standard Windows ICO container (Vista+ / Windows 10/11 / NSIS)
function buildIcoFromPngs(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = 1 (ICO)
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = [];
  let offset = 6 + entries.length * 16;

  for (const { size, data } of entries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size; // width (0 means 256)
    entry[1] = size >= 256 ? 0 : size; // height (0 means 256)
    entry[2] = 0; // color palette
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(data.length, 8); // byte size of PNG payload
    entry.writeUInt32LE(offset, 12); // offset from start of file
    dirEntries.push(entry);
    offset += data.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.data)]);
}

fs.mkdirSync(BUILD_DIR, { recursive: true });

const sizes = [16, 32, 48, 64, 256];
const frames = sizes.map((size) => ({ size, data: renderIconPng(size) }));

const png256 = frames.find((f) => f.size === 256).data;
const icoBuf = buildIcoFromPngs(frames);

fs.writeFileSync(path.join(BUILD_DIR, 'icon.png'), png256);
fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), icoBuf);

console.log(
  `Generated build/icon.png (${png256.length} bytes) and build/icon.ico (${icoBuf.length} bytes, sizes: ${sizes.join(', ')}).`,
);
