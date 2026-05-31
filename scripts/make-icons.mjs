// make-icons.mjs — GigScout icon generator.
// Zero external deps: draws the brand glyph (navy field + gold concentric-radar
// scout mark with a sweep arm) into an RGBA pixel buffer and encodes a valid PNG
// using Node's built-in zlib. Run: `node scripts/make-icons.mjs`
// Output: icons/icon16.png, icons/icon48.png, icons/icon128.png
//
// Design mirrors icons/icon.svg (the human-readable source of truth). If you have
// a rasterizer (sharp / resvg / ImageMagick) you can render icon.svg instead; this
// script exists so the build needs no native deps.

import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ICONS_DIR = join(__dirname, "..", "icons");

// Brand tokens
const NAVY = [0x0e, 0x1a, 0x3a];
const GOLD = [0xc9, 0xa1, 0x4a];

// --- tiny PNG encoder (truecolor + alpha, 8-bit) ---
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
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}
function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;   // bit depth
  ihdr[9] = 6;   // color type RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  // raw scanlines, filter byte 0 per row
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// --- supersampled drawing for crisp anti-aliased edges ---
function renderIcon(size) {
  const SS = 4;            // supersample factor
  const W = size * SS;
  const acc = new Float64Array(W * W * 4); // premultiplied accumulation in float

  const cx = W / 2, cy = W / 2;
  const s = W / 128;       // design authored on a 128 grid
  const rOuter = 44 * s, rMid = 30 * s, rDot = 10 * s;
  const ringW = 6 * s, armW = 7 * s;
  const cornerR = 26 * s;  // rounded-rect mask

  // sweep arm endpoint (upper-right), from center
  const ax = 100 * s, ay = 28 * s;

  function plot(x, y, rgb, a) {
    if (a <= 0) return;
    const i = (y * W + x) * 4;
    // src-over compositing onto whatever's there
    const da = acc[i + 3];
    const outA = a + da * (1 - a);
    if (outA <= 0) return;
    for (let c = 0; c < 3; c++) {
      acc[i + c] = (rgb[c] * a + acc[i + c] * da * (1 - a)) / outA;
    }
    acc[i + 3] = outA;
  }
  function distToSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    const qx = x1 + t * dx, qy = y1 + t * dy;
    return Math.hypot(px - qx, py - qy);
  }

  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5;
      // rounded-rect alpha (navy field)
      const clampX = Math.max(cornerR, Math.min(W - cornerR, px));
      const clampY = Math.max(cornerR, Math.min(W - cornerR, py));
      const inCornerDist = Math.hypot(px - clampX, py - clampY);
      const fieldA = clampEdge(cornerR - inCornerDist + 0.5);
      if (fieldA > 0) plot(x, y, NAVY, fieldA);

      const dCenter = Math.hypot(px - cx, py - cy);
      // outer ring (faint)
      const outerA = ringAlpha(dCenter, rOuter, ringW) * 0.45;
      if (outerA > 0) plot(x, y, GOLD, outerA);
      // mid ring
      const midA = ringAlpha(dCenter, rMid, ringW) * 0.7;
      if (midA > 0) plot(x, y, GOLD, midA);
      // center dot
      const dotA = clampEdge(rDot - dCenter + 0.5);
      if (dotA > 0) plot(x, y, GOLD, dotA);
      // sweep arm (rounded line)
      const armD = distToSeg(px, py, cx, cy, ax, ay);
      const armA = clampEdge(armW / 2 - armD + 0.5);
      if (armA > 0) plot(x, y, GOLD, armA);
    }
  }

  // downsample SS->1 (box filter) into RGBA bytes
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const i = ((y * SS + sy) * W + (x * SS + sx)) * 4;
          // un-premultiply not needed: acc holds straight color + alpha
          r += acc[i] * acc[i + 3];
          g += acc[i + 1] * acc[i + 3];
          b += acc[i + 2] * acc[i + 3];
          a += acc[i + 3];
        }
      }
      const n = SS * SS;
      const oa = a / n;
      const oi = (y * size + x) * 4;
      if (oa > 0) {
        out[oi] = Math.round(r / a);
        out[oi + 1] = Math.round(g / a);
        out[oi + 2] = Math.round(b / a);
      }
      out[oi + 3] = Math.round(oa * 255);
    }
  }
  return out;
}

function clampEdge(v) { return Math.max(0, Math.min(1, v)); }
function ringAlpha(d, radius, width) {
  // alpha=1 on the stroke band of given width centered at `radius`
  const inner = radius - width / 2, outer = radius + width / 2;
  return clampEdge(d - inner + 0.5) * clampEdge(outer - d + 0.5);
}

for (const size of [16, 48, 128]) {
  const rgba = renderIcon(size);
  const png = encodePNG(size, size, rgba);
  const file = join(ICONS_DIR, `icon${size}.png`);
  writeFileSync(file, png);
  console.log(`wrote ${file} (${png.length} bytes)`);
}
console.log("done.");
