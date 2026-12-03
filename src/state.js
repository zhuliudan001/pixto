// Application state: pure actions (s, ...) => s'. Views call store.set(s => A.xxx(s, ...)).
import { COLOR_MAP, allowedColorIds, similarColors } from "./colors.js";
import * as D from "./doc.js";

export const SIZES = [16, 26, 29, 32, 39, 52, 58, 64, 78, 104];
const LS_KEY = "pixto.doc", LS_PREFS = "pixto.prefs";

export const docOf = s => s.history.present;

function loadLS(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } }
function saveLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }

export function createAppState() {
  const saved = loadLS(LS_KEY);
  let doc = null;
  if (saved) { try { doc = D.documentFromJson(saved); } catch { doc = null; } }
  if (!doc) doc = D.createDocument(52);
  const prefs = loadLS(LS_PREFS) || {}, wide = window.matchMedia("(min-width: 901px)").matches;
  return {
    history: D.createHistory(doc),
    mode: "design",
    tool: "pen", brushMode: "free", brushSize: 1,
    colorId: "H7", colorLimit: "221", paletteTab: "all", paletteSearch: "", paletteSort: "id",
    selection: null, selFloating: false, clipboard: null,
    mirrorH: false, mirrorV: false,
    zoom: 1, panX: 0, panY: 0,
    showGrid: prefs.showGrid !== false, showRulers: prefs.showRulers !== false, showNumbers: !!prefs.showNumbers,
    assemblySelected: null, assemblyDone: new Set(),
    layerPanelOpen: wide, colorPanelOpen: wide,
    toast: null, dialog: null, confirm: null,
    cropRect: null,
    exportOpts: { resolution: "2K", showAuthor: false, author: "", watermark: false, wmText: "", showNumbers: true, showGrid: true, gridFreq: 0, showShadow: false, showCoordinates: true, showQR: false, qrText: "", sortBy: "count" },
    exportBusy: false, exportResult: null, exportError: null,
    importOpts: { mode: "restoration", width: 52, height: 52, fit: "fit", hardEdge: false, threshold: 45, src: null, srcName: "" },
    importBusy: false, importError: null, importPreview: null, importCrop: null,
    exportTab: "chart", voxPreview: null,
    penDown: null, strokePreview: null, hoverCell: null,
  };
}

export function persist(s) { saveLS(LS_KEY, D.documentToJson(docOf(s))); saveLS(LS_PREFS, { showGrid: s.showGrid, showRulers: s.showRulers, showNumbers: s.showNumbers }); }

// ---------- generic ----------
export function toast(s, msg, kind = "info") { return { ...s, toast: { msg, kind, id: (s.toast ? s.toast.id : 0) + 1 } }; }
export function clearToast(s) { return s.toast ? { ...s, toast: null } : s; }
export function openDialog(s, dialog) { return { ...s, dialog }; }
export function closeDialog(s) { return { ...s, dialog: null, exportBusy: false, exportResult: null, exportError: null, importBusy: false, importError: null, importPreview: null, importCrop: null, voxPreview: null }; }
export function askConfirm(s, msg, onYes) { return { ...s, confirm: { msg, onYes } }; }
export function answerConfirm(s, yes) { const c = s.confirm; s = { ...s, confirm: null }; return yes && c ? c.onYes(s) : s; }

function applyDoc(s, fn) {
  const h = D.historyApply(s.history, fn);
  if (h === s.history) return s;
  return { ...s, history: h, selection: null };
}
function replaceDoc(s, doc) { return { ...s, history: D.historyReplace(s.history, doc), selection: null, selFloating: false, assemblyDone: new Set(), assemblySelected: null, cropRect: null }; }

// ---------- tools / palette ----------
export function setTool(s, tool) {
  if (s.tool === tool) return s;
  return { ...s, tool, selection: null, selFloating: false, strokePreview: null, cropRect: null };
}
export function setBrushMode(s, m) { return { ...s, brushMode: m }; }
export function setBrushSize(s, n) { return { ...s, brushSize: Math.max(1, Math.min(8, n)) }; }
export function setColor(s, id) { return { ...s, colorId: id }; }
export function setPaletteTab(s, tab) { return { ...s, paletteTab: tab }; }
export function setPaletteSearch(s, q) { return { ...s, paletteSearch: q }; }
export function setPaletteSort(s, sort) { return { ...s, paletteSort: sort }; }
export function toggleLayerPanel(s) { return { ...s, layerPanelOpen: !s.layerPanelOpen }; }
export function toggleColorPanel(s) { return { ...s, colorPanelOpen: !s.colorPanelOpen }; }

export function setColorLimit(s, limit) {
  if (s.colorLimit === limit) return s;
  const allowed = allowedColorIds(limit);
  const outside = s.history.present.layers.some(l => l.grid.some(row => row.some(c => c && !allowed.has(c))));
  if (outside) return askConfirm(s, "切换色卡范围会删除不在新范围内的颜色，且不可撤销。继续？", st => {
    const doc = { ...docOf(st), layers: docOf(st).layers.map(l => ({ ...l, grid: l.grid.map(row => row.map(c => c && allowed.has(c) ? c : null)) })) };
    return { ...replaceDoc(st, doc), colorLimit: limit, colorId: allowed.has(st.colorId) ? st.colorId : "H7" };
  });
  return { ...s, colorLimit: limit, colorId: allowed.has(s.colorId) ? s.colorId : "H7" };
}

// ---------- view ----------
export function setZoomPan(s, zoom, panX, panY) { return { ...s, zoom, panX, panY }; }
export function toggleShowGrid(s) { return { ...s, showGrid: !s.showGrid }; }
export function toggleShowRulers(s) { return { ...s, showRulers: !s.showRulers }; }
export function toggleShowNumbers(s) { return { ...s, showNumbers: !s.showNumbers }; }
export function toggleMirrorH(s) { return { ...s, mirrorH: !s.mirrorH }; }
export function toggleMirrorV(s) { return { ...s, mirrorV: !s.mirrorV }; }

// ---------- history ----------
export function undo(s) { const h = D.historyUndo(s.history); return h === s.history ? s : { ...s, history: h, selection: null, selFloating: false }; }
export function redo(s) { const h = D.historyRedo(s.history); return h === s.history ? s : { ...s, history: h, selection: null, selFloating: false }; }

// ---------- painting ----------
export function beginStroke(s) { const h = D.historyBeginStroke(s.history); return h === s.history ? s : { ...s, history: h }; }
export function endStroke(s) { const h = D.historyCommitStroke(s.history); return h === s.history ? s : { ...s, history: h }; }

/** paint cells on the active layer. cells: [{x,y,id|null}] */
export function paintCells(s, cells) {
  const doc = docOf(s), layer = D.activeLayer(doc);
  if (!layer.visible || layer.locked) return s;
  const g = D.cloneGrid(layer.grid);
  let changed = false;
  for (const { x, y, id } of cells) {
    if (x < 0 || y < 0 || x >= doc.width || y >= doc.height) continue;
    if (g[y][x] !== (id || null)) { g[y][x] = id || null; changed = true; }
  }
  if (!changed) return s;
  const write = d => D.writeActiveGrid({ ...d, layers: d.layers.map(l => l.id !== layer.id ? { ...l, grid: g } : l) }, g);
  // during a stroke (pending snapshot held) mutate present in place; endStroke commits the whole stroke as one history entry
  if (s.history.pending) return { ...s, history: { ...s.history, present: write(s.history.present) } };
  return applyDoc(s, write);
}

export function paintLine(s, x0, y0, x1, y1, id) {
  const cells = [];
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, x = x0, y = y0;
  for (;;) { cells.push({ x, y, id }); if (x === x1 && y === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x += sx; } if (e2 <= dx) { err += dx; y += sy; } }
  return paintCells(s, cells);
}

export function paintShape(s, mode, x0, y0, x1, y1, id) {
  const cells = [], minX = Math.min(x0, x1), maxX = Math.max(x0, x1), minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
  if (mode === "rect") { for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) if (y === minY || y === maxY || x === minX || x === maxX) cells.push({ x, y, id }); }
  else {
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, rx = (maxX - minX) / 2 + .25, ry = (maxY - minY) / 2 + .25;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (rx === 0 || ry === 0 ? d <= 1 : d <= 1 && d >= Math.max(0, 1 - (2.2 / Math.min(rx, ry)))) cells.push({ x, y, id });
    }
  }
  return paintCells(s, cells);
}

export function deleteColorEverywhere(s, id) {
  const next = applyDoc(s, d => ({ ...d, layers: d.layers.map(l => l.locked ? l : { ...l, grid: l.grid.map(row => row.map(c => c === id ? null : c)) }) }));
  return next === s ? toast(s, `没有可删除的 ${id}（仅存在于锁定图层）`, "warn") : toast(next, `已删除全部 ${id}`, "ok");
}
export function replaceColorEverywhere(s, from, to) {
  return applyDoc(s, d => ({ ...d, layers: d.layers.map(l => l.locked ? l : { ...l, grid: l.grid.map(row => row.map(c => c === from ? to : c)) }) }));
}
export function replaceColorInSelection(s, from, to, sel) {
  return applyDoc(s, d => ({ ...d, layers: d.layers.map(l => l.locked ? l : { ...l, grid: l.grid.map((row, y) => row.map((c, x) => c === from && sel[y] && sel[y][x] ? to : c)) }) }));
}

// ---------- selection ----------
/** sel: boolean[][] mask */
export function setSelection(s, sel) { return { ...s, selection: sel, selFloating: false }; }
export function clearSelection(s) { return { ...s, selection: null, selFloating: false }; }

export function selectContour(s, x, y) {
  const grid = D.flatten(docOf(s)), id = grid[y]?.[x];
  if (!id) return clearSelection(s);
  const h = grid.length, w = grid[0].length, mask = Array.from({ length: h }, () => Array(w).fill(false)), stack = [[x, y]];
  mask[y][x] = true;
  while (stack.length) {
    const [cx, cy] = stack.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h || mask[ny][nx]) continue; if (grid[ny][nx] === id) { mask[ny][nx] = true; stack.push([nx, ny]); } }
  }
  return setSelection(s, mask);
}
export function selectSameColor(s, x, y) {
  const grid = D.flatten(docOf(s)), id = grid[y]?.[x];
  if (!id) return clearSelection(s);
  return setSelection(s, grid.map(row => row.map(c => c === id)));
}
export function selectRect(s, x0, y0, x1, y1) {
  const { width: w, height: h } = docOf(s), mask = Array.from({ length: h }, () => Array(w).fill(false));
  for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) if (y >= 0 && x >= 0 && y < h && x < w) mask[y][x] = true;
  return setSelection(s, mask);
}
export function selectAll(s) { const { width: w, height: h } = docOf(s); return setSelection(s, Array.from({ length: h }, () => Array(w).fill(true))); }
export function invertSelection(s) { if (!s.selection) return s; return setSelection(s, s.selection.map(r => r.map(v => !v))); }

export function growSelection(s) {
  if (!s.selection) return s;
  const sel = s.selection, h = sel.length, w = sel[0].length;
  return setSelection(s, sel.map((row, y) => row.map((v, x) => v || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => sel[y + dy]?.[x + dx]))));
}
export function shrinkSelection(s) {
  if (!s.selection) return s;
  const sel = s.selection, h = sel.length, w = sel[0].length;
  return setSelection(s, sel.map((row, y) => row.map((v, x) => v && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => sel[y + dy]?.[x + dx]))));
}

export function selectionBounds(sel) {
  if (!sel) return null;
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  sel.forEach((row, y) => row.forEach((v, x) => { if (v) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); } }));
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

export function copySelection(s, cut = false) {
  if (!s.selection) return s;
  const doc = docOf(s), b = selectionBounds(s.selection);
  const flat = D.flatten(doc);
  const clip = { w: b.w, h: b.h, cells: Array.from({ length: b.h }, (_, y) => Array.from({ length: b.w }, (_, x) => flat[b.y + y][b.x + x])) };
  let next = { ...s, clipboard: clip };
  if (cut) {
    // cut removes only from the active layer (it is where a paste would land)
    next = applyDoc(next, d => ({ ...d, layers: d.layers.map(l => l.id !== layer.id || l.locked ? l : { ...l, grid: l.grid.map((row, y) => row.map((c, x) => s.selection[y][x] ? null : c)) }) }));
  }
  return cut ? { ...next, selection: null } : next;
}
export function deleteSelection(s) {
  if (!s.selection) return s;
  const doc = docOf(s);
  // the selection is a mask over the visible composite, so clear it on every unlocked visible layer
  const next = applyDoc(s, d => ({ ...d, layers: d.layers.map(l => l.locked || !l.visible ? l : { ...l, grid: l.grid.map((row, y) => row.map((c, x) => s.selection[y][x] ? null : c)) }) }));
  return { ...next, selection: null };
}
export function pasteClipboard(s, x, y) {
  if (!s.clipboard) return s;
  const clip = s.clipboard, cells = [];
  clip.cells.forEach((row, cy) => row.forEach((id, cx) => { if (id) cells.push({ x: x + cx, y: y + cy, id }); }));
  const next = paintCells(s, cells);
  const doc = docOf(next), mask = Array.from({ length: doc.height }, () => Array(doc.width).fill(false));
  cells.forEach(c => { if (mask[c.y]?.[c.x] !== undefined) mask[c.y][c.x] = true; });
  return { ...next, selection: mask };
}
export function moveSelectionBy(s, dx, dy) {
  if (!s.selection) return s;
  const doc = docOf(s), layer = D.activeLayer(doc);
  if (layer.locked || !layer.visible) return s;
  const flat = D.flatten(doc), g = D.cloneGrid(layer.grid);
  const shifted = Array.from({ length: doc.height }, () => Array(doc.width).fill(false));
  s.selection.forEach((row, y) => row.forEach((v, x) => { if (v) g[y][x] = null; }));
  s.selection.forEach((row, y) => row.forEach((v, x) => { if (v && shifted[y + dy]?.[x + dx] !== undefined) shifted[y + dy][x + dx] = true; }));
  s.selection.forEach((row, y) => row.forEach((v, x) => { if (!v) return; const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < doc.width && ny < doc.height) g[ny][nx] = flat[y][x]; }));
  const write = d => D.writeActiveGrid(d, g);
  // during a drag (pending snapshot held) mutate present in place; endStroke commits the whole move as one history entry
  if (s.history.pending) return { ...s, history: { ...s.history, present: write(s.history.present) }, selection: shifted, selFloating: true };
  return { ...applyDoc(s, write), selection: shifted, selFloating: true };
}
export function flipSelection(s, axis) {
  if (!s.selection) return s;
  const doc = docOf(s), layer = D.activeLayer(doc), b = selectionBounds(s.selection);
  if (layer.locked || !layer.visible) return s;
  const flat = D.flatten(doc), g = D.cloneGrid(layer.grid);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const sx = b.x + (axis === "h" ? b.w - 1 - x : x), sy = b.y + (axis === "v" ? b.h - 1 - y : y);
    g[b.y + y][b.x + x] = s.selection[sy]?.[sx] ? flat[sy][sx] : layer.grid[b.y + y][b.x + x];
  }
  return applyDoc(s, d => D.writeActiveGrid({ ...d, layers: d.layers.map(l => l.id !== layer.id ? l : { ...l, grid: g }) }, g));
}
export function fillSelection(s, id) {
  if (!s.selection) return s;
  const cells = []; s.selection.forEach((row, y) => row.forEach((v, x) => { if (v) cells.push({ x, y, id }); }));
  return paintCells(s, cells);
}

// ---------- layers ----------
export function setActiveLayer(s, id) { return applyDoc(s, d => D.setActiveLayer(d, id)); }
export function addLayer(s) { return applyDoc(s, d => D.addLayer(d)); }
export function duplicateLayer(s, id) { return applyDoc(s, d => D.duplicateLayer(d, id)); }
export function deleteLayer(s, id) {
  if (s.history.present.layers.length === 1) return toast(s, "至少保留一个图层", "warn");
  return applyDoc(s, d => D.deleteLayer(d, id));
}
export function renameLayer(s, id, name) { if (!name.trim()) return s; return applyDoc(s, d => D.renameLayer(d, id, name.trim())); }
export function setLayerVisible(s, id, v) { return applyDoc(s, d => D.setLayerVisible(d, id, v)); }
export function setLayerLocked(s, id, v) { return applyDoc(s, d => D.setLayerLocked(d, id, v)); }
export function setLayerOpacity(s, id, v) { return applyDoc(s, d => D.setLayerOpacity(d, id, v)); }
export function reorderLayer(s, id, to) { return applyDoc(s, d => D.reorderLayer(d, id, to)); }
export function mergeLayers(s, ids) {
  try { return applyDoc(s, d => D.mergeLayers(d, ids)); }
  catch (e) { return toast(s, e.message, "warn"); }
}
export function moveLayerUp(s, id) { const i = s.history.present.layers.findIndex(l => l.id === id); return reorderLayer(s, id, i + 1); }
export function moveLayerDown(s, id) { const i = s.history.present.layers.findIndex(l => l.id === id); return reorderLayer(s, id, i - 1); }

// ---------- document ----------
export function newDoc(s, size) { return { ...replaceDoc(s, D.createDocument(size)), colorPanelOpen: window.matchMedia("(min-width: 901px)").matches }; }
export function resizeDoc(s, w, h) { return { ...replaceDoc(s, D.resizeDoc(docOf(s), w, h)), selection: null }; }
export function clearDoc(s) { return askConfirm(s, "清空所有图层的像素？此操作可用撤销恢复。", st => applyDoc(st, d => D.clearAllLayers(d))); }
export function importGrid(s, grid, w, h) {
  const doc = D.createDocument(Math.max(w, h));
  const g = D.emptyGrid(w, h);
  grid.forEach((row, y) => row.forEach((c, x) => { if (g[y]?.[x] !== undefined) g[y][x] = c || null; }));
  doc.width = w; doc.height = h; doc.layers[0].grid = g;
  return { ...replaceDoc(s, doc), zoom: 1, panX: 0, panY: 0 };
}
export function importDoc(s, doc) { return { ...replaceDoc(s, doc), zoom: 1, panX: 0, panY: 0 }; }
export function applyCrop(s, rect) {
  const doc = docOf(s);
  const nd = D.createDocument(1); nd.width = rect.w; nd.height = rect.h; nd.activeLayerId = doc.activeLayerId;
  nd.layers = doc.layers.map(l => ({ ...l, grid: l.grid.slice(rect.y, rect.y + rect.h).map(row => row.slice(rect.x, rect.x + rect.w)) }));
  return { ...replaceDoc(s, nd), zoom: 1, panX: 0, panY: 0 };
}

export function setExportOpt(s, k, v) { return { ...s, exportOpts: { ...s.exportOpts, [k]: v } }; }
export function setExportOpt2(s, k1, v1, k2, v2) { return { ...s, exportOpts: { ...s.exportOpts, [k1]: v1, [k2]: v2 } }; }
export function setExportTab(s, tab) { return { ...s, exportTab: tab, exportResult: null, exportError: null }; }
export function setImportOpt(s, k, v) { return { ...s, importOpts: { ...s.importOpts, [k]: v } }; }
export function openImportWith(s, src, srcName) { return { ...s, dialog: { type: "import" }, importOpts: { ...s.importOpts, src, srcName }, importPreview: null, importError: null }; }
export function setCropRect(s, r) { return { ...s, cropRect: r }; }

// ---------- assembly mode ----------
export function setMode(s, mode) { return { ...s, mode, assemblySelected: null, selection: null, cropRect: null }; }
export function toggleAssemblyCell(s, x, y) {
  const key = `${x},${y}`, done = new Set(s.assemblyDone);
  if (done.has(key)) done.delete(key); else done.add(key);
  return { ...s, assemblyDone: done };
}
export function resetAssembly(s) { return { ...s, assemblyDone: new Set() }; }
export function setAssemblySelected(s, id) { return { ...s, assemblySelected: s.assemblySelected === id ? null : id }; }
/** per-color done/total for assembly progress */
export function assemblyProgress(s) {
  const m = new Map();
  for (const row of D.flatten(docOf(s))) for (let x = 0; x < row.length; x++) { const id = row[x]; if (!id) continue; const e = m.get(id) || { done: 0, total: 0 }; e.total++; m.set(id, e); }
  for (const key of s.assemblyDone) { const [x, y] = key.split(",").map(Number); const id = D.flatten(docOf(s))[y]?.[x]; if (id && m.has(id)) m.get(id).done++; }
  return m;
}

export function countUsed(doc) {
  const m = new Map();
  for (const l of doc.layers) if (l.visible) for (const row of l.grid) for (const c of row) if (c) m.set(c, (m.get(c) || 0) + 1);
  return m;
}

export { similarColors, COLOR_MAP };
