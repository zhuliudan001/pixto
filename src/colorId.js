// 色号识别：框选区域 → 非白连通块 → 分桶主色 → Lab 最近邻（阈值 20）→ 色号集合
import { COLOR_MAP, nearestLab } from "./colors.js";

const WHITE = 220;      // r/g/b all above → background
const MAX_SIDE = 480;   // sample resolution of the cropped region
const BUCKET = 20;      // colour bucket size (0-255 / 20 → 13³ bins)
const LAB_MAX = 20;     // reject matches further than this in Lab

export function loadImage(src) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error("图片加载失败"));
    im.src = src;
  });
}

/**
 * Detect colour codes inside `rect` (image pixels) of `src`.
 * Returns [{ id, px, pct }] sorted by covered area (desc), or null when nothing is recognised.
 */
export async function detectColors(src, rect, allowedIds) {
  const img = await loadImage(src);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const rx = Math.max(0, Math.min(iw - 1, Math.round(rect.x)));
  const ry = Math.max(0, Math.min(ih - 1, Math.round(rect.y)));
  const rw = Math.max(1, Math.min(iw - rx, Math.round(rect.w)));
  const rh = Math.max(1, Math.min(ih - ry, Math.round(rect.h)));
  if (rw < 4 || rh < 4) throw new Error("选区太小");

  const scale = Math.min(1, MAX_SIDE / Math.max(rw, rh));
  const w = Math.max(1, Math.round(rw * scale)), h = Math.max(1, Math.round(rh * scale));
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, rx, ry, rw, rh, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  const white = i => px[i + 3] < 16 || (px[i] > WHITE && px[i + 1] > WHITE && px[i + 2] > WHITE);

  let lum = 0;
  for (let i = 0; i < px.length; i += 4) lum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
  const bright = lum / (w * h);

  const seen = new Uint8Array(w * h);
  const minArea = Math.max(24, 100 * scale * scale);
  const minSide = Math.max(3, 5 * scale);
  const hits = new Map(); // color id -> pixel count
  let kept = 0;

  for (let sy = 0; sy < h; sy++) for (let sx = 0; sx < w; sx++) {
    const p0 = sy * w + sx;
    if (seen[p0]) continue;
    seen[p0] = 1;
    if (white(p0 * 4)) continue;
    // flood fill (4-neighbour) collecting the blob's bbox and colour buckets
    const stack = [p0], buckets = new Map();
    let area = 0, x0 = sx, x1 = sx, y0 = sy, y1 = sy;
    while (stack.length) {
      const q = stack.pop(), qx = q % w, qy = (q - qx) / w, o = q * 4;
      area++;
      if (qx < x0) x0 = qx; if (qx > x1) x1 = qx;
      if (qy < y0) y0 = qy; if (qy > y1) y1 = qy;
      const key = ((px[o] / BUCKET) | 0) * 289 + ((px[o + 1] / BUCKET) | 0) * 17 + ((px[o + 2] / BUCKET) | 0);
      const b = buckets.get(key);
      if (b) { b.n++; b.r += px[o]; b.g += px[o + 1]; b.b += px[o + 2]; }
      else buckets.set(key, { n: 1, r: px[o], g: px[o + 1], b: px[o + 2] });
      const nb = [q - w, q + w, qx > 0 ? q - 1 : -1, qx < w - 1 ? q + 1 : -1];
      for (const q2 of nb) {
        if (q2 < 0 || q2 >= w * h || seen[q2] || white(q2 * 4)) continue;
        seen[q2] = 1; stack.push(q2);
      }
    }
    if (area < minArea || x1 - x0 + 1 < minSide || y1 - y0 + 1 < minSide) continue;
    let top = null;
    for (const b of buckets.values()) if (!top || b.n > top.n) top = b;
    const m = nearestLab({ r: Math.round(top.r / top.n), g: Math.round(top.g / top.n), b: Math.round(top.b / top.n) }, allowedIds);
    if (!m || m.dist >= LAB_MAX) continue;
    hits.set(m.color.id, (hits.get(m.color.id) || 0) + area);
    kept += area;
  }

  // bright sheets are usually photographed on white paper: keep white available as a code
  if (bright > 180 && COLOR_MAP.has("H2") && (!allowedIds || allowedIds.size === 0 || allowedIds.has("H2")) && !hits.has("H2")) {
    hits.set("H2", Math.max(1, Math.round(minArea)));
  }
  if (!hits.size) return null;
  const total = Math.max(kept, 1);
  return [...hits.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => ({ id, px: Math.round(n / (scale * scale)), pct: Math.round((n / total) * 100) }));
}
