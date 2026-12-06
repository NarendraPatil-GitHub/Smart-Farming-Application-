import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const rawScanlines = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    rawScanlines[rowStart] = 0; // filter type None
    rgba.copy(rawScanlines, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(rawScanlines, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mixColor(c1, c2, t) {
  const k = clamp(t, 0, 1);
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * k),
    Math.round(c1[1] + (c2[1] - c1[1]) * k),
    Math.round(c1[2] + (c2[2] - c1[2]) * k),
    Math.round((c1[3] ?? 255) + ((c2[3] ?? 255) - (c1[3] ?? 255)) * k),
  ];
}

function blendOver(dst, src, alphaFactor = 1) {
  const a = clamp(((src[3] ?? 255) / 255) * alphaFactor, 0, 1);
  const inv = 1 - a;
  return [
    Math.round(src[0] * a + dst[0] * inv),
    Math.round(src[1] * a + dst[1] * inv),
    Math.round(src[2] * a + dst[2] * inv),
    255,
  ];
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const b = c1 / c2;
  const pbx = ax + b * vx;
  const pby = ay + b * vy;
  return Math.hypot(px - pbx, py - pby);
}

function renderKrishiSetuIcon(size, isMaskable) {
  const rgba = Buffer.alloc(size * size * 4);
  // Maskable icons keep key artwork inside the central 80% safe zone
  const scale = isMaskable ? 1.18 : 1.0;
  const aa = 2.2 / size;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      // Normalized coordinates [-1, 1]
      const rawX = ((px + 0.5) / size) * 2 - 1;
      const rawY = ((py + 0.5) / size) * 2 - 1;

      // Squircle mask for 'any' icons; full bleed for 'maskable'
      let outerAlpha = 1.0;
      if (!isMaskable) {
        const rx = Math.max(Math.abs(rawX) - 0.56, 0);
        const ry = Math.max(Math.abs(rawY) - 0.56, 0);
        const cornerDist = Math.hypot(rx, ry) - 0.41;
        outerAlpha = 1 - smoothstep(-aa, aa, cornerDist);
      }

      if (outerAlpha <= 0) {
        const idx = (py * size + px) * 4;
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
        continue;
      }

      const x = rawX * scale;
      const y = rawY * scale;

      // 1. Deep Emerald Agricultural Tech Background Gradient
      const bgT = clamp((rawY + 1) * 0.5, 0, 1);
      let color = mixColor([4, 78, 56, 255], [6, 46, 34, 255], bgT);

      // Subtle golden sky glow near upper center
      const sunCx = 0.0;
      const sunCy = -0.18;
      const sunDist = Math.hypot(x - sunCx, y - sunCy);
      const glow = clamp(1 - sunDist / 0.85, 0, 1);
      color = blendOver(color, [245, 158, 11, 255], glow * glow * 0.25);

      // 2. Rising Golden Sun & Solar Ring (Indian Farming Dawn)
      const sunRadius = 0.34;
      if (y < 0.26) {
        const sunMask = 1 - smoothstep(sunRadius - aa * 2, sunRadius + aa * 2, sunDist);
        if (sunMask > 0) {
          const sunGrad = clamp((y - (sunCy - sunRadius)) / (sunRadius * 2), 0, 1);
          const sunCol = mixColor([254, 240, 138, 255], [245, 158, 11, 255], sunGrad);
          color = blendOver(color, sunCol, sunMask);
        }
        // Outer solar halo ring
        const haloRing = Math.abs(sunDist - 0.42);
        const haloMask = 1 - smoothstep(0.012, 0.012 + aa * 2, haloRing);
        if (haloMask > 0 && y < 0.16) {
          color = blendOver(color, [253, 224, 71, 255], haloMask * 0.45);
        }
      }

      // 3. Terraced Green Farmland Furrows (7/12 Plots & Rolling Fields)
      const horizon1 = 0.24 + 0.07 * Math.cos(x * 2.4);
      if (y > horizon1 - aa * 2) {
        const m1 = smoothstep(horizon1 - aa * 2, horizon1 + aa * 2, y);
        const fieldCol1 = mixColor([16, 185, 129, 255], [5, 150, 105, 255], clamp((y - horizon1) / 0.6, 0, 1));
        color = blendOver(color, fieldCol1, m1);

        // Converging perspective crop rows on field
        const rowPhase = Math.sin((x / Math.max(0.25, y + 0.1)) * 9.5);
        const rowMask = smoothstep(0.65, 0.92, rowPhase);
        color = blendOver(color, [167, 243, 208, 255], m1 * rowMask * 0.28);
      }

      const horizon2 = 0.44 - 0.08 * Math.cos(x * 2.1 + 0.6);
      if (y > horizon2 - aa * 2) {
        const m2 = smoothstep(horizon2 - aa * 2, horizon2 + aa * 2, y);
        const fieldCol2 = mixColor([5, 150, 105, 255], [6, 78, 59, 255], clamp((y - horizon2) / 0.55, 0, 1));
        color = blendOver(color, fieldCol2, m2);
      }

      // 4. "Setu" Digital Bridge Arch Spanning the Farmland
      const archY = 0.26 + 0.28 * (x * x);
      const archDist = Math.abs(y - archY);
      if (Math.abs(x) <= 0.72) {
        const archMask = 1 - smoothstep(0.042 - aa, 0.042 + aa, archDist);
        if (archMask > 0) {
          const bridgeCol = mixColor([253, 224, 71, 255], [217, 119, 6, 255], Math.abs(x) / 0.72);
          color = blendOver(color, bridgeCol, archMask);
        }
      }
      // Bridge suspension pillars
      for (const pxCol of [-0.46, -0.23, 0.23, 0.46]) {
        const topY = 0.26 + 0.28 * (pxCol * pxCol);
        const botY = 0.56;
        const dPillar = distToSegment(x, y, pxCol, topY, pxCol, botY);
        const pillarMask = 1 - smoothstep(0.022 - aa, 0.022 + aa, dPillar);
        if (pillarMask > 0) {
          color = blendOver(color, [251, 191, 36, 255], pillarMask * 0.9);
        }
      }

      // 5. Central Crop Sprout / Twin Leaves Rising from the Bridge
      // Central stem
      const stemDist = distToSegment(x, y, 0.0, 0.34, 0.0, -0.34);
      const stemMask = 1 - smoothstep(0.036 - aa, 0.036 + aa, stemDist);
      if (stemMask > 0) {
        color = blendOver(color, [236, 253, 245, 255], stemMask);
      }

      // Left leaf: tilted ellipse
      {
        const lx = x - -0.22;
        const ly = y - -0.10;
        const ang = -0.58;
        const rx = lx * Math.cos(ang) - ly * Math.sin(ang);
        const ry = lx * Math.sin(ang) + ly * Math.cos(ang);
        const leafEq = Math.hypot(rx / 0.24, ry / 0.105);
        const leafMask = 1 - smoothstep(1 - aa * 4, 1 + aa * 4, leafEq);
        if (leafMask > 0) {
          const leafCol = mixColor([167, 243, 208, 255], [16, 185, 129, 255], clamp((rx + 0.24) / 0.48, 0, 1));
          color = blendOver(color, leafCol, leafMask);
        }
      }

      // Right leaf: tilted ellipse
      {
        const lx = x - 0.22;
        const ly = y - -0.14;
        const ang = 0.58;
        const rx = lx * Math.cos(ang) - ly * Math.sin(ang);
        const ry = lx * Math.sin(ang) + ly * Math.cos(ang);
        const leafEq = Math.hypot(rx / 0.24, ry / 0.105);
        const leafMask = 1 - smoothstep(1 - aa * 4, 1 + aa * 4, leafEq);
        if (leafMask > 0) {
          const leafCol = mixColor([167, 243, 208, 255], [16, 185, 129, 255], clamp((0.24 - rx) / 0.48, 0, 1));
          color = blendOver(color, leafCol, leafMask);
        }
      }

      // Top center shoot leaf
      {
        const lx = x;
        const ly = y - -0.36;
        const leafEq = Math.hypot(lx / 0.10, ly / 0.19);
        const leafMask = 1 - smoothstep(1 - aa * 4, 1 + aa * 4, leafEq);
        if (leafMask > 0) {
          const leafCol = mixColor([236, 253, 245, 255], [52, 211, 153, 255], clamp((ly + 0.19) / 0.38, 0, 1));
          color = blendOver(color, leafCol, leafMask);
        }
      }

      // 6. Digital Agritech Sensor Nodes along lower bridge deck
      const nodeCoords = [
        [-0.46, 0.56],
        [0.0, 0.48],
        [0.46, 0.56],
      ];
      // Connecting data link lines
      const link1 = distToSegment(x, y, -0.46, 0.56, 0.0, 0.48);
      const link2 = distToSegment(x, y, 0.0, 0.48, 0.46, 0.56);
      const linkMask = 1 - smoothstep(0.015 - aa, 0.015 + aa, Math.min(link1, link2));
      if (linkMask > 0) {
        color = blendOver(color, [167, 243, 208, 255], linkMask * 0.85);
      }

      for (const [nx, ny] of nodeCoords) {
        const nd = Math.hypot(x - nx, y - ny);
        const outerNode = 1 - smoothstep(0.055 - aa, 0.055 + aa, nd);
        if (outerNode > 0) {
          color = blendOver(color, [254, 240, 138, 255], outerNode);
        }
        const innerNode = 1 - smoothstep(0.026 - aa, 0.026 + aa, nd);
        if (innerNode > 0) {
          color = blendOver(color, [6, 78, 59, 255], innerNode);
        }
      }

      // Subtle inner border highlight for 'any' icon
      if (!isMaskable) {
        const rx = Math.max(Math.abs(rawX) - 0.56, 0);
        const ry = Math.max(Math.abs(rawY) - 0.56, 0);
        const borderDist = Math.abs(Math.hypot(rx, ry) - 0.395);
        const borderMask = 1 - smoothstep(0.008, 0.008 + aa, borderDist);
        color = blendOver(color, [167, 243, 208, 255], borderMask * 0.28);
      }

      const idx = (py * size + px) * 4;
      rgba[idx] = color[0];
      rgba[idx + 1] = color[1];
      rgba[idx + 2] = color[2];
      rgba[idx + 3] = Math.round(255 * outerAlpha);
    }
  }

  return encodeRgbaPng(size, size, rgba);
}

const targets = [
  { file: 'pwa-192x192.png', size: 192, maskable: false },
  { file: 'pwa-512x512.png', size: 512, maskable: false },
  { file: 'pwa-maskable-192x192.png', size: 192, maskable: true },
  { file: 'pwa-maskable-512x512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: false },
  { file: 'favicon-32x32.png', size: 32, maskable: false },
];

for (const t of targets) {
  const outPath = path.join(PUBLIC_DIR, t.file);
  const pngBuffer = renderKrishiSetuIcon(t.size, t.maskable);
  fs.writeFileSync(outPath, pngBuffer);
  console.log(`Generated ${t.file} (${t.size}x${t.size}, ${pngBuffer.length} bytes)`);
}
