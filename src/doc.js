// Pattern document: version 2, layers, history (undo/redo)
import { COLORS, COLOR_MAP, HEX_MAP, nearestColor } from "./colors.js";

export const VERSION = 2;

export function emptyGrid(w, h) { return Array.from({ length: h }, () => Array(w).fill(null)); }

export function createDocument(size = 52) {
  return {
    version: VERSION, width: size, height: size, activeLayerId: "layer-1",
    layers: [{ id: "layer-1", name: "图层 1", visible: true, locked: false, opacity: 1, grid: emptyGrid(size, size) }],
    source: null,
  };
}

export function cloneGrid(g) { return g.map(r => r.slice()); }
export function cloneLayer(l) { return { ...l, grid: cloneGrid(l.grid) }; }
export function cloneDoc(d) { return { ...d, layers: d.layers.map(cloneLayer) }; }
export function gridsEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let y = 0; y < a.length; y++) { if (a[y].length !== b[y].length) return false; for (let x = 0; x < a[y].length; x++) if (a[y][x] !== b[y][x]) return false; }
  return true;
}
export function docsEqual(a, b) {
  if (a.width !== b.width || a.height !== b.height || a.activeLayerId !== b.activeLayerId || a.layers.length !== b.layers.length) return false;
  return a.layers.every((l, i) => { const m = b.layers[i]; return l.id === m.id && l.name === m.name && l.visible === m.visible && l.locked === m.locked && l.opacity === m.opacity && gridsEqual(l.grid, m.grid); });
}

export function flatten(doc) {
  const hasAlpha = doc.layers.some(l => l.visible && (l.opacity ?? 1) < 1);
  const out = emptyGrid(doc.width, doc.height);
  if (!hasAlpha) {
    for (const l of doc.layers) if (l.visible) for (let y = 0; y < doc.height; y++) for (let x = 0; x < doc.width; x++) { const c = l.grid[y][x]; if (c !== null) out[y][x] = c; }
    return out;
  }
  // 有半透明层：按图层顺序在白底上混色，再量化回色卡（保证导出所见即所得）
  const cache = new Map();
  const q = (r, g, b) => {
    const k = `${r | 0},${g | 0},${b | 0}`; let id = cache.get(k);
    if (id === undefined) { const c = nearestColor({ r: r | 0, g: g | 0, b: b | 0 }, null, false); id = c ? c.id : null; cache.set(k, id); }
    return id;
  };
  for (let y = 0; y < doc.height; y++) for (let x = 0; x < doc.width; x++) {
    let r = 255, g = 255, b = 255, has = false;
    for (const l of doc.layers) {
      if (!l.visible) continue;
      const a = Math.max(0, Math.min(1, l.opacity ?? 1)); if (a <= 0) continue;
      const c = l.grid[y][x]; if (c == null) continue;
      const col = COLOR_MAP.get(c); if (!col) continue;
      r = col.rgb.r * a + r * (1 - a); g = col.rgb.g * a + g * (1 - a); b = col.rgb.b * a + b * (1 - a); has = true;
    }
    if (has) out[y][x] = q(r, g, b);
  }
  return out;
}
export function activeLayer(doc) { return doc.layers.find(l => l.id === doc.activeLayerId) || doc.layers[0]; }

function nextLayerId(doc) { const ids = new Set(doc.layers.map(l => l.id)); let i = doc.layers.length + 1; while (ids.has(`layer-${i}`)) i++; return `layer-${i}`; }
function updateLayer(doc, id, fn) { return { ...doc, layers: doc.layers.map(l => l.id === id ? fn(cloneLayer(l)) : cloneLayer(l)) }; }

export function addLayer(doc) {
  const id = nextLayerId(doc);
  const layer = { id, name: `图层 ${id.replace("layer-", "")}`, visible: true, locked: false, opacity: 1, grid: emptyGrid(doc.width, doc.height) };
  return { ...doc, activeLayerId: id, layers: [...doc.layers.map(cloneLayer), layer] };
}
export function duplicateLayer(doc, id) {
  const i = doc.layers.findIndex(l => l.id === id); if (i < 0) return doc;
  const src = doc.layers[i], nid = nextLayerId(doc);
  const copy = { ...cloneLayer(src), id: nid, name: `${src.name} 副本` };
  const layers = doc.layers.map(cloneLayer); layers.splice(i + 1, 0, copy);
  return { ...doc, activeLayerId: nid, layers };
}
export function deleteLayer(doc, id) {
  if (doc.layers.length === 1) throw new Error("至少保留一个图层");
  const i = doc.layers.findIndex(l => l.id === id);
  const layers = doc.layers.filter(l => l.id !== id).map(cloneLayer);
  let active = doc.activeLayerId; if (active === id) active = (layers[i] || layers[i - 1]).id;
  return { ...doc, layers, activeLayerId: active };
}
export function renameLayer(doc, id, name) { return updateLayer(doc, id, l => ({ ...l, name })); }
export function setLayerVisible(doc, id, v) { return updateLayer(doc, id, l => ({ ...l, visible: v })); }
export function setLayerLocked(doc, id, v) { return updateLayer(doc, id, l => ({ ...l, locked: v })); }
export function setLayerOpacity(doc, id, v) { return updateLayer(doc, id, l => ({ ...l, opacity: v })); }
export function setActiveLayer(doc, id) { return doc.layers.some(l => l.id === id) ? { ...doc, activeLayerId: id } : doc; }
export function reorderLayer(doc, id, to) {
  const from = doc.layers.findIndex(l => l.id === id); if (from < 0) return doc;
  to = Math.max(0, Math.min(doc.layers.length - 1, to)); if (from === to) return doc;
  const layers = doc.layers.map(cloneLayer); const [m] = layers.splice(from, 1); layers.splice(to, 0, m);
  return { ...doc, layers };
}
export function mergeLayers(doc, ids, includeHidden = false) {
  ids = [...new Set(ids)]; if (ids.length < 2) throw new Error("合并至少需要两个图层");
  const picked = ids.map(id => ({ id, idx: doc.layers.findIndex(l => l.id === id) })).sort((a, b) => a.idx - b.idx);
  const srcs = picked.map(p => doc.layers[p.idx]);
  if (!includeHidden && srcs.some(l => !l.visible)) throw new Error("隐藏图层不参与合并");
  const grid = emptyGrid(doc.width, doc.height);
  const cache = new Map();
  const q = (r, g, b) => { const k = `${r | 0},${g | 0},${b | 0}`; let id = cache.get(k); if (id === undefined) { const c = nearestColor({ r: r | 0, g: g | 0, b: b | 0 }, null, false); id = c ? c.id : null; cache.set(k, id); } return id; };
  for (const l of srcs) {
    const a = Math.max(0, Math.min(1, l.opacity ?? 1)); if (a <= 0) continue;
    for (let y = 0; y < doc.height; y++) for (let x = 0; x < doc.width; x++) {
      const c = l.grid[y][x]; if (c == null) continue;
      if (a >= 1) { grid[y][x] = c; continue; }
      const top = COLOR_MAP.get(c); if (!top) continue;
      const base = grid[y][x] ? COLOR_MAP.get(grid[y][x])?.rgb : { r: 255, g: 255, b: 255 };
      if (!base) continue;
      grid[y][x] = q(top.rgb.r * a + base.r * (1 - a), top.rgb.g * a + base.g * (1 - a), top.rgb.b * a + base.b * (1 - a));
    }
  }
  const merged = { id: nextLayerId(doc), name: "合并图层", visible: true, locked: false, opacity: 1, grid };
  const set = new Set(ids), rest = doc.layers.filter(l => !set.has(l.id)).map(cloneLayer);
  rest.splice(picked[0].idx, 0, merged);
  const active = set.has(doc.activeLayerId) ? merged.id : doc.activeLayerId;
  return { ...doc, layers: rest, activeLayerId: active };
}
export function writeActiveGrid(doc, grid) {
  const l = activeLayer(doc);
  if (!l.visible) throw Object.assign(new Error("当前图层已隐藏，无法绘制"), { code: "hidden" });
  if (l.locked) throw Object.assign(new Error("当前图层已锁定，无法修改"), { code: "locked" });
  if (grid.length !== doc.height || grid[0].length !== doc.width) return doc;
  return updateLayer(doc, l.id, x => ({ ...x, grid: cloneGrid(grid) }));
}
export function resizeDoc(doc, w, h) {
  if (w === doc.width && h === doc.height) return doc;
  const ox = Math.floor((w - doc.width) / 2), oy = Math.floor((h - doc.height) / 2);
  const layers = doc.layers.map(l => {
    const g = emptyGrid(w, h);
    for (let y = 0; y < l.grid.length; y++) for (let x = 0; x < l.grid[y].length; x++) { const c = l.grid[y][x]; if (c !== null) { const nx = x + ox, ny = y + oy; if (nx >= 0 && ny >= 0 && nx < w && ny < h) g[ny][nx] = c; } }
    return { ...l, grid: g };
  });
  return { ...doc, width: w, height: h, layers };
}
export function clearAllLayers(doc) { return { ...doc, layers: doc.layers.map(l => ({ ...l, grid: emptyGrid(doc.width, doc.height) })) }; }

// ---------- serialization ----------
function normalizeCell(v) { if (v === null || v === undefined || v === "") return null; if (typeof v === "string" && v) return v; if (typeof v === "object" && typeof v.id === "string") return v.id; return null; }
function paletteLookup(palette) {
  const map = new Map(HEX_MAP);
  if (Array.isArray(palette)) palette.forEach(p => p && typeof p.hex === "string" && typeof p.id === "string" && map.set(p.hex.toUpperCase(), p.id));
  else if (palette && typeof palette === "object") Object.entries(palette).forEach(([id, hex]) => { if (typeof hex === "string") map.set(hex.toUpperCase(), id); });
  return map;
}
function parseGridRows(rows, lookup) {
  if (!Array.isArray(rows)) throw new Error("工程文件损坏：图层数据不是数组");
  return rows.map(row => {
    if (!Array.isArray(row)) throw new Error("工程文件损坏：图层行不是数组");
    return row.map(c => { const v = normalizeCell(c); if (v && COLOR_MAP.has(v)) return v; if (v && lookup) { const m = lookup.get(v.toUpperCase()); if (m) return m; } return v && COLOR_MAP.has(v) ? v : null; });
  });
}
export function documentToJson(doc, extra = {}) {
  return {
    version: VERSION, width: doc.width, height: doc.height, activeLayerId: doc.activeLayerId,
    layers: doc.layers.map(l => ({ id: l.id, name: l.name, visible: l.visible, locked: l.locked, opacity: l.opacity, grid: l.grid.map(r => r.map(c => c ?? "")) })),
    grid: flatten(doc).map(r => r.map(c => c ?? "")),
    palette: Object.fromEntries(COLORS.map(c => [c.id, c.hex])),
    source: doc.source ? { src: doc.source.src, name: doc.source.name || "", w: doc.source.w || 0, h: doc.source.h || 0 } : null,
    ...extra,
  };
}
/** original image kept with the project (for 查看原图); anything but a data:image URL is dropped */
function parseSource(v) {
  if (!v || typeof v !== "object" || typeof v.src !== "string" || !/^data:image\//.test(v.src)) return null;
  return { src: v.src, name: typeof v.name === "string" ? v.name : "", w: +v.w || 0, h: +v.h || 0 };
}
export function documentFromJson(json) {
  if (!json || typeof json !== "object") throw new Error("图纸数据格式错误");
  let doc;
  if (json.version === VERSION && Array.isArray(json.layers)) {
    const w = json.width, h = json.height;
    if (!(w > 0 && h > 0)) throw new Error("尺寸无效");
    if (!json.layers.length) throw new Error("工程文件损坏：没有图层");
    for (const l of json.layers) {
      if (!l || typeof l !== "object") throw new Error("工程文件损坏：图层数据无效");
      const g = l.grid;
      if (!Array.isArray(g) || g.length !== h || g.some(r => !Array.isArray(r) || r.length !== w))
        throw new Error(`工程文件损坏：图层「${l.name || l.id || "?"}」网格尺寸与图纸 ${w}×${h} 不符`);
    }
    const lookup = paletteLookup(json.palette);
    const layers = json.layers.map((l, i) => ({
      id: typeof l.id === "string" && l.id ? l.id : `layer-${i + 1}`,
      name: typeof l.name === "string" ? l.name : `图层 ${i + 1}`,
      visible: l.visible !== false, locked: l.locked === true, opacity: typeof l.opacity === "number" ? l.opacity : 1,
      grid: parseGridRows(l.grid, lookup),
    }));
    doc = { version: VERSION, width: w, height: h, activeLayerId: layers.some(l => l.id === json.activeLayerId) ? json.activeLayerId : layers[0].id, layers, source: parseSource(json.source) };
  } else {
    let rows = Array.isArray(json.grid) ? json.grid : Array.isArray(json.pixels) ? json.pixels : null;
    let w = json.width, h = json.height;
    if (!rows && json.cells && w > 0 && h > 0) {
      const lookup = paletteLookup(json.palette);
      const g = emptyGrid(w, h);
      json.cells.forEach(c => { if (c && Number.isInteger(c.x) && Number.isInteger(c.y) && c.y >= 0 && c.x >= 0 && c.y < h && c.x < w) { const v = normalizeCell(c.color); if (v) g[c.y][c.x] = lookup.get(v.toUpperCase()) || v; } });
      doc = { version: VERSION, width: w, height: h, activeLayerId: "layer-1", layers: [{ id: "layer-1", name: "图层 1", visible: true, locked: false, opacity: 1, grid: g }], source: parseSource(json.source) };
    } else {
      if (!rows || !rows.length) throw new Error("图纸缺少网格数据");
      const lookup = paletteLookup(json.palette);
      const grid = parseGridRows(rows, lookup);
      const width = Math.max(...grid.map(r => r.length)), height = grid.length;
      const fixed = grid.map(r => { const out = Array(width).fill(null); for (let x = 0; x < r.length; x++) out[x] = r[x]; return out; });
      doc = { version: VERSION, width, height, activeLayerId: "layer-1", layers: [{ id: "layer-1", name: "图层 1", visible: true, locked: false, opacity: 1, grid: fixed }], source: parseSource(json.source) };
    }
  }
  return doc;
}

// ---------- history store ----------
const LIMIT = 100;
export function createHistory(present) { return { past: [], present, future: [], pending: null }; }
function push(h, present) { return { past: [...h.past, present].slice(-LIMIT), present, future: [], pending: null }; }
export function historyUndo(h) { if (!h.past.length) return h; return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future].slice(0, LIMIT), pending: null }; }
export function historyRedo(h) { if (!h.future.length) return h; return { past: [...h.past, h.present].slice(-LIMIT), present: h.future[0], future: h.future.slice(1), pending: null }; }
export function historyBeginStroke(h) { return h.pending ? h : { ...h, pending: cloneDoc(h.present) }; }
export function historyCommitStroke(h) {
  if (!h.pending) return h;
  if (docsEqual(h.pending, h.present)) return { ...h, pending: null };
  // keep the edited present; the pre-stroke snapshot goes to past so undo restores it
  return { past: [...h.past, h.pending].slice(-LIMIT), present: h.present, future: [], pending: null };
}
export function historyApply(h, fn) {
  const next = fn(cloneDoc(h.present));
  if (docsEqual(next, h.present)) return h;
  return push({ ...h, pending: null }, next);
}
export function historyReplace(h, next) {
  const p = h.pending && !docsEqual(h.pending, h.present) ? [...h.past, h.pending].slice(-LIMIT) : h.past;
  if (docsEqual(h.present, next)) return { ...h, past: p, pending: null };
  return { past: [...p, h.present].slice(-LIMIT), present: next, future: [], pending: null };
}
export function historyClear(h) { return { past: [], present: h.present, future: [], pending: null }; }
