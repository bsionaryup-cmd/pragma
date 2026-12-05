/**
 * Minimal subtle-motion set: side balloons + top bunting only.
 * Strict silhouette patch so the live base is not wiped by white rectangles.
 */
import sharp from "sharp";
import fs from "fs";
import path from "path";

const ROOT = path.resolve("public/thiago-david");
const SRC = path.join(ROOT, "tarjeta.jpg");
const OUT_DIR = path.join(ROOT, "layers");
const W = 682;
const H = 1024;

const LAYERS = [
  {
    id: "bunting-left",
    left: 0,
    top: 0,
    width: 220,
    height: 95,
    mode: "bunting",
    motionPad: 8,
    dilate: 6,
    clearSides: ["right", "bottom"],
  },
  {
    id: "bunting-right",
    left: 460,
    top: 0,
    width: 222,
    height: 98,
    mode: "bunting",
    motionPad: 8,
    dilate: 6,
    clearSides: ["left", "bottom"],
  },
  {
    id: "balloon-left",
    left: 0,
    top: 100,
    width: 145,
    height: 185,
    mode: "balloon",
    motionPad: 10,
    dilate: 10,
    clearSides: ["top", "right", "bottom"],
  },
  {
    id: "balloon-right",
    left: 535,
    top: 95,
    width: 147,
    height: 190,
    mode: "balloon",
    motionPad: 10,
    dilate: 10,
    clearSides: ["top", "left", "bottom"],
  },
];

function pct(n, total) {
  return `${((n / total) * 100).toFixed(3)}%`;
}

function clampBox(box) {
  const left = Math.max(0, box.left | 0);
  const top = Math.max(0, box.top | 0);
  const right = Math.min(W, left + (box.width | 0));
  const bottom = Math.min(H, top + (box.height | 0));
  return {
    left,
    top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}

function lum(r, g, b) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function sat(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function isCore(r, g, b, mode) {
  const L = lum(r, g, b);
  const S = sat(r, g, b);
  const br = b - r;

  if (mode === "balloon") {
    // Reject washed sky cyan
    if (L > 200 && S < 0.28 && r > 155) return false;
    const body =
      b > 135 &&
      br > 40 &&
      b > g + 10 &&
      r < 165 &&
      L > 105 &&
      L < 205 &&
      S > 0.24;
    const polka = b > 115 && br > 28 && r < 150 && L > 85 && L < 165 && S > 0.2;
    const highlight = L > 245 && S < 0.06 && r > 230;
    const string = L < 100 && Math.max(r, g, b) < 145 && r > 25;
    return body || polka || highlight || string;
  }

  if (mode === "bunting") {
    if (L > 210 && S < 0.16 && b >= r - 2) return false; // clouds
    const flag =
      b > 125 &&
      br > 22 &&
      g > 80 &&
      r < 190 &&
      L > 90 &&
      L < 210 &&
      S > 0.14;
    const string =
      r > 50 && r < 170 && g > 30 && g < 130 && b < 110 && r >= g - 8 && L < 155;
    const white = L > 235 && S < 0.1 && Math.abs(b - r) <= 8 && r > 215;
    return flag || string || white;
  }

  return false;
}

function isNearSubject(r, g, b, mode) {
  if (isCore(r, g, b, mode)) return true;
  const L = lum(r, g, b);
  const S = sat(r, g, b);
  if (mode === "balloon" || mode === "bunting") {
    if (L > 215 && S < 0.15) return false; // don't dilate into pale sky/cloud
    if (b > 120 && b > r + 15 && L > 115 && L < 220 && S > 0.12) return true;
  }
  return false;
}

function dilateMask(mask, width, height, passes, allow) {
  let cur = mask;
  for (let p = 0; p < passes; p++) {
    const next = new Uint8Array(cur);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        if (cur[idx]) continue;
        if (
          !(
            cur[idx - 1] ||
            cur[idx + 1] ||
            cur[idx - width] ||
            cur[idx + width]
          )
        ) {
          continue;
        }
        if (allow && !allow(idx)) continue;
        next[idx] = 1;
      }
    }
    cur = next;
  }
  return cur;
}

function fillHoles(mask, width, height) {
  const exterior = new Uint8Array(width * height);
  const q = [];
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const idx = y * width + x;
    if (exterior[idx] || mask[idx]) return;
    exterior[idx] = 1;
    q.push(idx);
  };
  for (let x = 0; x < width; x++) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    push(0, y);
    push(width - 1, y);
  }
  while (q.length) {
    const idx = q.pop();
    const x = idx % width;
    const y = (idx / width) | 0;
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
  const out = new Uint8Array(mask);
  for (let i = 0; i < out.length; i++) {
    if (!out[i] && !exterior[i]) out[i] = 1;
  }
  return out;
}

function clearBorder(mask, width, height, border = 3, sides = ["top", "right", "bottom", "left"]) {
  const out = new Uint8Array(mask);
  const top = sides.includes("top");
  const right = sides.includes("right");
  const bottom = sides.includes("bottom");
  const left = sides.includes("left");
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (
        (top && y < border) ||
        (bottom && y >= height - border) ||
        (left && x < border) ||
        (right && x >= width - border)
      ) {
        out[y * width + x] = 0;
      }
    }
  }
  return out;
}

function featherAlpha(buf, width, height, channels, radius) {
  const alpha = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) alpha[i] = buf[i * channels + 3] / 255;
  const tmp = new Float32Array(alpha);
  const r = Math.max(1, radius | 0);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        let n = 0;
        for (let dy = -r; dy <= r; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= height) continue;
          for (let dx = -r; dx <= r; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= width) continue;
            if (dx * dx + dy * dy > r * r) continue;
            sum += alpha[yy * width + xx];
            n++;
          }
        }
        tmp[y * width + x] = sum / Math.max(1, n);
      }
    }
    alpha.set(tmp);
  }
  const out = Buffer.from(buf);
  for (let i = 0; i < width * height; i++) {
    out[i * channels + 3] = Math.round(Math.min(1, alpha[i]) * 255);
  }
  return out;
}

async function extractAlphaSprite(baseBuf, region) {
  const box = clampBox(region);
  const { data, info } = await sharp(baseBuf)
    .extract(box)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const out = Buffer.from(data);
  const keep = new Uint8Array(width * height);

  const q = [];
  const trySeed = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const idx = y * width + x;
    if (keep[idx]) return;
    const i = idx * channels;
    if (!isCore(out[i], out[i + 1], out[i + 2], region.mode)) return;
    keep[idx] = 1;
    q.push(idx);
  };

  const stepX = Math.max(2, (width / 20) | 0);
  const stepY = Math.max(2, (height / 20) | 0);
  for (let y = stepY; y < height - 1; y += stepY) {
    for (let x = stepX; x < width - 1; x += stepX) trySeed(x, y);
  }
  for (let y = (height * 0.2) | 0; y < height * 0.8; y += 2) {
    for (let x = (width * 0.2) | 0; x < width * 0.8; x += 2) trySeed(x, y);
  }

  while (q.length) {
    const idx = q.pop();
    const x = idx % width;
    const y = (idx / width) | 0;
    trySeed(x + 1, y);
    trySeed(x - 1, y);
    trySeed(x, y + 1);
    trySeed(x, y - 1);
  }

  let coreCount = 0;
  for (let i = 0; i < keep.length; i++) if (keep[i]) coreCount++;
  const coreRatio = coreCount / keep.length;

  let mask = dilateMask(keep, width, height, region.dilate ?? 8, (idx) => {
    const i = idx * channels;
    return isNearSubject(out[i], out[i + 1], out[i + 2], region.mode);
  });
  mask = fillHoles(mask, width, height);
  mask = clearBorder(mask, width, height, 3, region.clearSides);

  for (let i = 0; i < width * height; i++) {
    out[i * channels + 3] = mask[i] ? 255 : 0;
  }

  const feathered = featherAlpha(
    out,
    width,
    height,
    channels,
    Math.max(2, Math.round(Math.min(width, height) * 0.025)),
  );

  return {
    png: await sharp(feathered, { raw: { width, height, channels } })
      .png()
      .toBuffer(),
    box,
    coreRatio,
  };
}

/** Patch strictly under opaque sprite pixels (+ tiny dilate for travel). */
async function softPatch(baseBuf, region, spritePng) {
  const travel = region.motionPad || 8;
  const box = clampBox(region);

  const pad = 24;
  const sx = Math.max(0, box.left - pad);
  const sy = Math.max(0, box.top - pad);
  const sw = Math.min(W - sx, box.width + pad * 2);
  const sh = Math.min(H - sy, box.height + pad * 2);

  const sample = await sharp(baseBuf)
    .extract({ left: sx, top: sy, width: sw, height: sh })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let n = 0;
  for (let i = 0; i < sample.data.length; i += sample.info.channels) {
    const r = sample.data[i];
    const g = sample.data[i + 1];
    const b = sample.data[i + 2];
    const L = lum(r, g, b);
    const S = sat(r, g, b);
    if (!(L > 185 && S < 0.25 && b >= r - 4)) continue;
    rSum += r;
    gSum += g;
    bSum += b;
    n++;
  }
  const fill =
    n > 15
      ? { r: Math.round(rSum / n), g: Math.round(gSum / n), b: Math.round(bSum / n) }
      : { r: 200, g: 225, b: 245 };

  // No region blur — blur was softening nearby art in the live base
  const local = await sharp(baseBuf)
    .extract({ left: box.left, top: box.top, width: box.width, height: box.height })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const sprite = await sharp(spritePng)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = local.info;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    // Strict: only solid subject pixels
    mask[i] = sprite.data[i * sprite.info.channels + 3] > 160 ? 1 : 0;
  }
  const dilated = dilateMask(mask, width, height, Math.max(3, Math.round(travel / 3)), null);

  const out = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const bi = i * channels;
    const oi = i * 4;
    // Sky sample dominates under subject hole — keep neighbors sharp
    out[oi] = Math.round(local.data[bi] * 0.2 + fill.r * 0.8);
    out[oi + 1] = Math.round(local.data[bi + 1] * 0.2 + fill.g * 0.8);
    out[oi + 2] = Math.round(local.data[bi + 2] * 0.2 + fill.b * 0.8);
    out[oi + 3] = dilated[i] ? 255 : 0;
  }

  const feathered = featherAlpha(out, width, height, 4, 2);

  return {
    png: await sharp(feathered, { raw: { width, height, channels: 4 } })
      .png()
      .toBuffer(),
    left: box.left,
    top: box.top,
  };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const f of fs.readdirSync(OUT_DIR)) {
    if (f.endsWith(".png") || f === "manifest.json") {
      fs.unlinkSync(path.join(OUT_DIR, f));
    }
  }
  for (const f of fs.readdirSync(ROOT)) {
    if (f.startsWith("_qa")) fs.unlinkSync(path.join(ROOT, f));
  }

  const baseBuf = await fs.promises.readFile(SRC);
  const composites = [];
  const manifest = [];

  for (const layer of LAYERS) {
    const { png, box, coreRatio } = await extractAlphaSprite(baseBuf, layer);
    if (coreRatio < 0.06) {
      console.warn("skip", layer.id, coreRatio);
      continue;
    }
    await fs.promises.writeFile(path.join(OUT_DIR, `${layer.id}.png`), png);
    const patch = await softPatch(baseBuf, { ...layer, ...box }, png);
    composites.push({ input: patch.png, left: patch.left, top: patch.top });
    manifest.push({
      id: layer.id,
      src: `/thiago-david/layers/${layer.id}.png`,
      left: pct(box.left, W),
      top: pct(box.top, H),
      width: pct(box.width, W),
      height: pct(box.height, H),
      mode: layer.mode,
      motionPad: layer.motionPad,
      coreRatio: Number(coreRatio.toFixed(3)),
      px: box,
    });
  }

  await sharp(baseBuf)
    .composite(composites)
    .webp({ quality: 94 })
    .toFile(path.join(ROOT, "tarjeta-live.webp"));

  await fs.promises.writeFile(
    path.join(OUT_DIR, "manifest.json"),
    JSON.stringify({ width: W, height: H, layers: manifest }, null, 2),
  );

  await sharp(path.join(ROOT, "tarjeta-live.webp"))
    .resize(341, 512)
    .png()
    .toFile(path.join(ROOT, "_qa-live.png"));

  console.log("ok", manifest.map((m) => `${m.id}(${m.coreRatio})`).join(", "));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
