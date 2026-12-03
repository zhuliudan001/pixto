// Canvas view: rendering + pointer interaction for the bead grid
import { h } from "./ui.js";
import { COLOR_MAP } from "./colors.js";
import * as D from "./doc.js";
import * as A from "./state.js";

const BG = "#e5e7eb", CHECKER = "#f3f4f6";
const MIN_ZOOM = 0.05, MAX_ZOOM = 40;

export function Canvas() {
  return h("canvas", { id: "board", style: "touch-action:none;display:block;width:100%;height:100%;outline:none;cursor:crosshair", tabindex: 0 });
}

export function setupCanvas(canvas, store) {
  const ctx = canvas.getContext("2d");
  let view = { zoom: 1, panX: 0, panY: 0 };
  let drag = null, dpr = 1, longPress = false;
  const touches = new Map(); // pointerId → {x,y} for pinch
  let pinchStart = null;

  function state() { return store.get(); }

  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(r.width * dpr)); canvas.height = Math.max(1, Math.round(r.height * dpr));
    draw();
  }

  // view transform: cell (x,y) → screen px
  function cellSize() { return view.zoom * 20; }
  function origin() {
    const s = state(), d = s.history.present;
    const r = canvas.getBoundingClientRect();
    return { x: (r.width - d.width * cellSize()) / 2 + view.panX, y: (r.height - d.height * cellSize()) / 2 + view.panY };
  }
  function cellAt(px, py) {
    const o = origin(), cs = cellSize(), d = state().history.present;
    return { x: Math.floor((px - o.x) / cs), y: Math.floor((py - o.y) / cs) };
  }
  function fitView() {
    const r = canvas.getBoundingClientRect(), d = state().history.present, pad = 40;
    const z = Math.min((r.width - pad * 2) / (d.width * 20), (r.height - pad * 2) / (d.height * 20));
    view = { zoom: clampZoom(z), panX: 0, panY: 0 };
    store.set(s => A.setZoomPan(s, view.zoom, view.panX, view.panY));
  }
  function clampZoom(z) { return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z)); }
  function setView(z, x, y) { view = { zoom: clampZoom(z), panX: x, panY: y }; store.set(s => A.setZoomPan(s, view.zoom, view.panX, view.panY)); }

  function zoomAt(px, py, factor) {
    const cs0 = cellSize(), o = origin();
    const z = clampZoom(view.zoom * factor);
    const cs = z * 20, d = state().history.present, r = canvas.getBoundingClientRect();
    const cx = (px - o.x) / cs0, cy = (py - o.y) / cs0; // cell coords under cursor
    const nx = px - cx * cs - (r.width - d.width * cs) / 2, ny = py - cy * cs - (r.height - d.height * cs) / 2;
    setView(z, nx, ny);
  }

  // ---------- drawing ----------
  function draw() {
    const s = state(), d = s.history.present, r = canvas.getBoundingClientRect();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BG; ctx.fillRect(0, 0, r.width, r.height);
    const cs = cellSize(), o = origin(), W = d.width * cs, H = d.height * cs;
    // checkerboard
    ctx.fillStyle = CHECKER;
    for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) if ((x + y) % 2 === 0) ctx.fillRect(o.x + x * cs, o.y + y * cs, cs, cs);
    // layers (bottom → top)
    for (const l of d.layers) {
      if (!l.visible) continue;
      const alpha = l.opacity;
      ctx.globalAlpha = alpha;
      for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) {
        const c = l.grid[y][x]; if (!c) continue;
        const col = COLOR_MAP.get(c); if (!col) continue;
        ctx.fillStyle = col.hex; ctx.fillRect(o.x + x * cs, o.y + y * cs, cs, cs);
      }
      ctx.globalAlpha = 1;
    }
    // grid lines
    if (s.showGrid && cs >= 3) {
      ctx.strokeStyle = "rgba(0,0,0,0.18)"; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= d.width; x++) { const px = Math.round(o.x + x * cs) + .5; ctx.moveTo(px, o.y); ctx.lineTo(px, o.y + H); }
      for (let y = 0; y <= d.height; y++) { const py = Math.round(o.y + y * cs) + .5; ctx.moveTo(o.x, py); ctx.lineTo(o.x + W, py); }
      ctx.stroke();
      if (cs >= 12) { // 5-cell emphasis
        ctx.strokeStyle = "rgba(0,0,0,0.32)"; ctx.beginPath();
        for (let x = 0; x <= d.width; x += 5) { const px = Math.round(o.x + x * cs) + .5; ctx.moveTo(px, o.y); ctx.lineTo(px, o.y + H); }
        for (let y = 0; y <= d.height; y += 5) { const py = Math.round(o.y + y * cs) + .5; ctx.moveTo(o.x, py); ctx.lineTo(o.x + W, py); }
        ctx.stroke();
      }
    }
    // color ids
    if (s.showNumbers && cs >= 11) {
      ctx.font = `bold ${Math.floor(cs * .5)}px Inter, system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const flat = D.flatten(d);
      for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) {
        const c = flat[y][x]; if (!c) continue; const col = COLOR_MAP.get(c); if (!col) continue;
        const lum = (col.rgb.r * 299 + col.rgb.g * 587 + col.rgb.b * 114) / 1000;
        ctx.fillStyle = lum > 125 ? "rgba(0,0,0,0.75)" : "rgba(255,255,255,0.85)";
        ctx.fillText(c, o.x + x * cs + cs / 2, o.y + y * cs + cs / 2);
      }
    }
    // selection
    if (s.selection) {
      ctx.fillStyle = "rgba(59,130,246,0.18)";
      for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) if (s.selection[y][x]) ctx.fillRect(o.x + x * cs, o.y + y * cs, cs, cs);
      ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
      for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) if (s.selection[y][x]) {
        const px = o.x + x * cs, py = o.y + y * cs;
        ctx.beginPath();
        if (!s.selection[y][x - 1]) { ctx.moveTo(px, py); ctx.lineTo(px, py + cs); }
        if (!s.selection[y][x + 1]) { ctx.moveTo(px + cs, py); ctx.lineTo(px + cs, py + cs); }
        if (!s.selection[y - 1]?.[x]) { ctx.moveTo(px, py); ctx.lineTo(px + cs, py); }
        if (!s.selection[y + 1]?.[x]) { ctx.moveTo(px, py + cs); ctx.lineTo(px + cs, py + cs); }
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    // crop rect
    if (s.cropRect) {
      const b = normRect(s.cropRect);
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillRect(o.x, o.y, W, b.y * cs); ctx.fillRect(o.x, o.y + (b.y + b.h) * cs, W, H - (b.y + b.h) * cs);
      ctx.fillRect(o.x, o.y + b.y * cs, b.x * cs, b.h * cs); ctx.fillRect(o.x + (b.x + b.w) * cs, o.y + b.y * cs, W - (b.x + b.w) * cs, b.h * cs);
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.strokeRect(o.x + b.x * cs, o.y + b.y * cs, b.w * cs, b.h * cs);
    }
    // assembly mode
    if (s.mode === "assembly") {
      const flat = D.flatten(d);
      if (s.assemblySelected) {
        ctx.fillStyle = "rgba(17,24,39,0.55)";
        for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) if (flat[y][x] !== s.assemblySelected) ctx.fillRect(o.x + x * cs, o.y + y * cs, cs, cs);
      }
      ctx.fillStyle = "rgba(229,231,235,0.85)";
      for (const key of s.assemblyDone) { const [x, y] = key.split(",").map(Number); ctx.fillRect(o.x + x * cs, o.y + y * cs, cs, cs); }
    }
    // hover
    if (s.hoverCell && s.mode === "design" && !drag) {
      ctx.strokeStyle = "rgba(37,99,235,0.9)"; ctx.lineWidth = 1.5;
      ctx.strokeRect(o.x + s.hoverCell.x * cs, o.y + s.hoverCell.y * cs, cs, cs);
    }
    // stroke preview (line/rect/circle)
    if (s.strokePreview) {
      const p = s.strokePreview, col = p.id ? COLOR_MAP.get(p.id) : null;
      for (const c of p.cells) {
        const px = o.x + c.x * cs, py = o.y + c.y * cs;
        if (c.id && col) { ctx.globalAlpha = .6; ctx.fillStyle = col.hex; ctx.fillRect(px, py, cs, cs); ctx.globalAlpha = 1; }
        else { ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.fillRect(px, py, cs, cs); }
      }
    }
  }

  function normRect(r) { return { x: Math.min(r.x0, r.x1), y: Math.min(r.y0, r.y1), w: Math.abs(r.x0 - r.x1) + 1, h: Math.abs(r.y0 - r.y1) + 1 }; }

  // ---------- interaction ----------
  function pointerPos(e) { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  // Two-finger pan + pinch zoom (touch). Stored per pointer; first move of the 2nd finger anchors the gesture.
  function pinchAnchor() {
    const [a, b] = [...touches.values()];
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, dist = Math.hypot(b.x - a.x, b.y - a.y);
    const o = origin(), cs = cellSize();
    pinchStart = { zoom: view.zoom, dist, cx, cy, cellX: (cx - o.x) / cs, cellY: (cy - o.y) / cs, panX: view.panX, panY: view.panY }; // keep the cell under the midpoint fixed
  }
  function pinchMove() {
    const [a, b] = [...touches.values()];
    if (!pinchStart) { pinchAnchor(); return; }
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, dist = Math.hypot(b.x - a.x, b.y - a.y);
    const z = clampZoom(pinchStart.zoom * dist / pinchStart.dist), cs = z * 20, d = state().history.present, r = canvas.getBoundingClientRect();
    const nx = cx - pinchStart.cellX * cs - (r.width - d.width * cs) / 2, ny = cy - pinchStart.cellY * cs - (r.height - d.height * cs) / 2;
    setView(z, nx, ny);
  }
  function mirrorCells(cell) {
    const s = state(), d = s.history.present, out = [cell];
    if (s.mirrorH && d.width - 1 - cell.x !== cell.x) out.push({ x: d.width - 1 - cell.x, y: cell.y });
    if (s.mirrorV && d.height - 1 - cell.y !== cell.y) out.push({ x: cell.x, y: d.height - 1 - cell.y });
    if (s.mirrorH && s.mirrorV) out.push({ x: d.width - 1 - cell.x, y: d.height - 1 - cell.y });
    return out;
  }
  function paintAt(cell, first) {
    store.set(st => A.paintCells(st, paintCellsAt(cell)));
  }
  function paintCellsAt(cell) {
    const s = state();
    if (cell.x < 0 || cell.y < 0 || cell.x >= s.history.present.width || cell.y >= s.history.present.height) return [];
    const id = s.tool === "eraser" ? null : s.colorId;
    const cells = []; const sz = s.brushSize, half = Math.floor(sz / 2);
    for (let dy = 0; dy < sz; dy++) for (let dx = 0; dx < sz; dx++) for (const m of mirrorCells({ x: cell.x + dx - half, y: cell.y + dy - half })) cells.push({ x: m.x, y: m.y, id });
    return cells;
  }
  function shapeCells(x0, y0, x1, y1) {
    const s = state(), id = s.tool === "eraser" ? null : s.colorId, cells = [];
    const mode = s.brushMode;
    if (mode === "line") { const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let err = dx + dy, x = x0, y = y0; for (;;) { cells.push({ x, y, id }); if (x === x1 && y === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x += sx; } if (e2 <= dx) { err += dx; y += sy; } } }
    else if (mode === "rect") { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) if (y === y0 || y === y1 || x === x0 || x === x1) cells.push({ x, y, id }); }
    else { const minX = Math.min(x0, x1), maxX = Math.max(x0, x1), minY = Math.min(y0, y1), maxY = Math.max(y0, y1), cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, rx = (maxX - minX) / 2 + .25, ry = (maxY - minY) / 2 + .25; for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) { const dd = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2; if (rx === 0 || ry === 0 ? dd <= 1 : dd <= 1 && dd >= Math.max(0, 1 - 2.2 / Math.min(rx, ry))) cells.push({ x, y, id }); } }
    return cells;
  }

  function onDown(e) {
    canvas.focus();
    if (e.pointerType === "touch") {
      touches.set(e.pointerId, pointerPos(e));
      if (touches.size === 2) { // second finger: abort any stroke/selection in progress, start pinch
        if (drag) { const d = drag; drag = null; if (d.kind === "paint") store.set(st => A.endStroke(st)); else if (d.kind === "moveSel") store.set(st => A.endStroke(st)); else if (d.kind === "select" || d.kind === "shape") store.set(st => ({ ...st, strokePreview: null })); }
        canvas.releasePointerCapture?.(e.pointerId);
        pinchAnchor();
        return;
      }
      if (touches.size > 2) return;
    }
    const p = pointerPos(e), s = state(), cell = cellAt(p.x, p.y);
    canvas.setPointerCapture?.(e.pointerId);
    const wantPan = s.mode === "design" && (s.tool === "hand" || e.button === 1 || (e.button === 2 && s.tool !== "select") || e.ctrlKey || e.metaKey);
    if (wantPan) { drag = { kind: "pan", sx: p.x, sy: p.y, px: view.panX, py: view.panY, moved: false }; return; }
    if (s.mode === "assembly") {
      if (e.button === 0) store.set(st => A.toggleAssemblyCell(st, cell.x, cell.y));
      else { const flat = D.flatten(s.history.present), id = flat[cell.y]?.[cell.x]; if (id) store.set(st => A.setAssemblySelected(st, id)); }
      return;
    }
    if (s.mode === "design" && e.button === 2 && s.tool !== "select" && s.tool !== "eyedropper") { drag = { kind: "pan", sx: p.x, sy: p.y, px: view.panX, py: view.panY, moved: false }; return; }
    if (e.pointerType === "touch" && (s.tool === "pen" || s.tool === "eraser" || s.tool === "select")) { // long-press → context menu (no right button on touch)
      const t = setTimeout(() => {
        if (!drag || drag.kind === "pan") return;
        const d = drag; drag = null;
        if (d.kind === "paint") store.set(st => A.endStroke(st));
        else store.set(st => ({ ...st, strokePreview: null }));
        longPress = true;
        openContextMenu(e, cell);
      }, 450);
      drag = { kind: "pending", t, cell }; return;
    }
    switch (s.tool) {
      case "hand": drag = { kind: "pan", sx: p.x, sy: p.y, px: view.panX, py: view.panY, moved: false }; break;
      case "pen": case "eraser":
        if (s.brushMode === "free") { store.set(st => A.beginStroke(st)); paintAt(cell, true); drag = { kind: "paint", last: cell, erase: s.tool === "eraser" }; }
        else drag = { kind: "shape", start: cell };
        break;
      case "fill": {
        const layer = D.activeLayer(s.history.present);
        if (layer.locked || !layer.visible) { drag = null; break; }
        const flat = D.flatten(s.history.present), target = flat[cell.y]?.[cell.x] ?? null, id = s.colorId; // flood over the *visible* colour, so empty cells on the active layer that show another layer's beads still form one region
        if (target === id) { drag = null; break; }
        const g = D.cloneGrid(layer.grid), W = layer.grid[0].length, H = layer.grid.length, stack = [[cell.x, cell.y]], seen = new Set();
        while (stack.length) { const [x, y] = stack.pop(), k = `${x},${y}`; if (seen.has(k) || x < 0 || y < 0 || x >= W || y >= H) continue; seen.add(k); if ((flat[y]?.[x] ?? null) !== target) continue; g[y][x] = id; stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); }
        const cells = [...seen].filter(k => { const [x, y] = k.split(",").map(Number); return g[y][x] === id; });
        if (cells.length) { store.set(st => A.beginStroke(st)); store.set(st => A.paintCells(st, cells.map(k => { const [x, y] = k.split(",").map(Number); return { x, y, id }; }))); store.set(st => A.endStroke(st)); }
        drag = null; break;
      }
      case "select": {
      if (s.selection && s.selection[cell.y]?.[cell.x]) { store.set(st => A.beginStroke(st)); drag = { kind: "moveSel", start: cell, dx: 0, dy: 0 }; break; }
      drag = { kind: "select", start: cell, moved: false, shift: e.shiftKey }; break;
    }
      case "eyedropper": { const flat = D.flatten(s.history.present), id = flat[cell.y]?.[cell.x]; if (id) { store.set(st => A.setColor(st, id)); store.set(st => A.toast(st, `已吸取 ${id}`, "ok")); } drag = null; break; }
      case "replace": { const flat = D.flatten(s.history.present), from = flat[cell.y]?.[cell.x]; if (from) store.set(st => A.replaceColorEverywhere(st, from, st.colorId)); drag = null; break; }
      case "deleteColor": { const flat = D.flatten(s.history.present), id = flat[cell.y]?.[cell.x]; if (id) store.set(st => A.deleteColorEverywhere(st, id)); else store.set(st => A.toast(st, "该位置没有珠子", "warn")); drag = null; break; }
    }
    if (drag && drag.kind === "pan" && e.button === 2) drag.ctx = true;
  }

  function onMove(e) {
    if (e.pointerType === "touch" && touches.has(e.pointerId)) {
      touches.set(e.pointerId, pointerPos(e));
      if (touches.size >= 2) { pinchMove(); return; }
      if (pinchStart) return; // one finger still down after a pinch: don't resume painting until all fingers lift
    }
    const p = pointerPos(e), s = state(), cell = cellAt(p.x, p.y);
    if (drag && drag.kind === "pending") { // finger moved before the long-press fired → promote to the tool's normal drag
      clearTimeout(drag.t);
      const start = drag.cell;
      drag = null;
      if (s.tool === "pen" || s.tool === "eraser") {
        if (s.brushMode === "free") { store.set(st => A.beginStroke(st)); paintAt(start); paintAt(cell); drag = { kind: "paint", last: cell, erase: s.tool === "eraser" }; }
        else drag = { kind: "shape", start };
      } else drag = { kind: "select", start, moved: false, shift: false };
    }
    if (!drag) {
      if (!e.pointerType || e.pointerType === "mouse") if (s.hoverCell?.x !== cell.x || s.hoverCell?.y !== cell.y) store.set(st => ({ ...st, hoverCell: cell }));
      return;
    }
    switch (drag.kind) {
      case "pan": { const dx = p.x - drag.sx, dy = p.y - drag.sy; if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true; setView(view.zoom, drag.px + dx, drag.py + dy); break; }
      case "paint": {
        // interpolate from last cell to current cell
        const cells = [], id = s.tool === "eraser" ? null : s.colorId, sz = s.brushSize, half = Math.floor(sz / 2);
        const x0 = drag.last.x, y0 = drag.last.y, x1 = cell.x, y1 = cell.y;
        const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
        for (let i = 1; i <= steps; i++) { const x = Math.round(x0 + (x1 - x0) * i / steps), y = Math.round(y0 + (y1 - y0) * i / steps); for (let dy = 0; dy < sz; dy++) for (let dx = 0; dx < sz; dx++) for (const m of mirrorCells({ x: x + dx - half, y: y + dy - half })) cells.push({ x: m.x, y: m.y, id }); }
        if (cells.length) store.set(st => A.paintCells(st, cells));
        drag.last = cell; break;
      }
      case "shape": {
        const cells = shapeCells(drag.start.x, drag.start.y, cell.x, cell.y);
        store.set(st => ({ ...st, strokePreview: { cells, id: st.tool === "eraser" ? null : st.colorId } }));
        break;
      }
      case "select": {
        if (!drag.moved && Math.abs(cell.x - drag.start.x) + Math.abs(cell.y - drag.start.y) > 0) drag.moved = true;
        if (drag.moved) store.set(st => A.selectRect(st, drag.start.x, drag.start.y, cell.x, cell.y));
        break;
      }
      case "moveSel": {
        const dx = cell.x - drag.start.x - drag.dx, dy = cell.y - drag.start.y - drag.dy;
        if (dx || dy) { drag.dx += dx; drag.dy += dy; store.set(st => A.moveSelectionBy(st, dx, dy)); }
        break;
      }
    }
  }

  function onUp(e) {
    if (e.pointerType === "touch") {
      const wasPinch = !!pinchStart;
      touches.delete(e.pointerId);
      if (touches.size < 2) pinchStart = null;
      if (wasPinch) { if (touches.size === 1 && drag && drag.kind !== "pan") drag = null; return; } // swallow the lift after a pinch
      if (longPress) { longPress = false; return; } // menu already open; don't treat the lift as a tap
    }
    if (drag && drag.kind === "pending") { // short tap: run the tool at the touch-down cell
      clearTimeout(drag.t);
      const start = drag.cell; drag = null;
      const st = state();
      if (st.tool === "select") { if (st.selection && st.selection[start.y]?.[start.x]) { store.set(x => A.beginStroke(x)); drag = { kind: "moveSel", start, dx: 0, dy: 0 }; } else { store.set(x => A.selectContour(x, start.x, start.y)); } return; }
      if (st.brushMode === "free") { store.set(x => { const a = A.beginStroke(x); const b = A.paintCells(a, paintCellsAt(start)); return A.endStroke(b); }); }
      else store.set(x => { const a = A.beginStroke(x); const b = A.paintCells(a, shapeCells(start.x, start.y, start.x, start.y)); return A.endStroke(b); });
      return;
    }
    const p = pointerPos(e), s = state(), cell = cellAt(p.x, p.y);
    if (!drag) return;
    const d = drag; drag = null;
    if (d.kind === "moveSel") { store.set(st => A.endStroke(st)); return; }
    switch (d.kind) {
      case "pan": if (d.ctx) openContextMenu(e, cell); break;
      case "paint": store.set(st => A.endStroke(st)); break;
      case "shape": { const cells = shapeCells(d.start.x, d.start.y, cell.x, cell.y); store.set(st => { const a = A.beginStroke(st); const b = A.paintCells(a, cells); return { ...A.endStroke(b), strokePreview: null }; }); break; }
      case "select": if (!d.moved) store.set(st => e.shiftKey ? A.growSelection(st) : A.selectContour(st, cell.x, cell.y)); break;
    }
  }

  function openContextMenu(e, cell) {
    e.preventDefault();
    const s = state(), flat = D.flatten(s.history.present), id = flat[cell.y]?.[cell.x];
    const items = [];
    if (id) { items.push({ label: `吸取 ${id}`, act: st => A.setColor(st, id) }); items.push({ label: `替换 ${id} 为当前色`, act: st => A.replaceColorEverywhere(st, id, st.colorId) }); items.push({ label: `删除全部 ${id}`, act: st => A.deleteColorEverywhere(st, id) }); items.push({ label: `选中同色 ${id}`, act: st => A.selectSameColor(st, cell.x, cell.y) }); items.push({ sep: true }); }
    if (s.selection) {
      items.push({ label: "复制", act: st => A.copySelection(st, false) }, { label: "剪切", act: st => A.copySelection(st, true) }, { label: "粘贴到此处", act: st => A.pasteClipboard(st, cell.x, cell.y), disabled: !s.clipboard });
      items.push({ sep: true });
      items.push({ label: "删除", act: st => A.deleteSelection(st) }, { label: "填充当前色", act: st => A.fillSelection(st, st.colorId) });
      items.push({ sep: true });
      items.push({ label: "水平翻转", act: st => A.flipSelection(st, "h") }, { label: "垂直翻转", act: st => A.flipSelection(st, "v") });
      items.push({ sep: true }, { label: "取消选择", act: st => A.clearSelection(st) });
    } else {
      items.push({ label: "粘贴到此处", act: st => A.pasteClipboard(st, cell.x, cell.y), disabled: !s.clipboard }, { sep: true });
    }
    items.push({ label: "全选", act: st => A.selectAll(st) });
    items.push({ sep: true }, { label: "适应窗口", act: () => fitView() });
    store.set(st => ({ ...st, contextMenu: { x: e.clientX, y: e.clientY, cell, items } }));
  }

  function onWheel(e) { e.preventDefault(); const p = pointerPos(e); if (e.ctrlKey) zoomAt(p.x, p.y, Math.exp(-e.deltaY * .01)); else setView(view.zoom, view.panX - e.deltaX, view.panY - e.deltaY); }
  function onDblClick(e) { e.preventDefault(); fitView(); }

  let fitted = false;
  const ro = new ResizeObserver(() => {
    resize();
    // fit once, after the canvas has its real CSS size (the first callback can fire with the default 300x150 box)
    if (!fitted && canvas.clientWidth > 300) { fitted = true; requestAnimationFrame(() => { resize(); fitView(); }); }
  });
  ro.observe(canvas);
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("pointerleave", () => { if (!drag) store.set(st => st.hoverCell ? { ...st, hoverCell: null } : st); });
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("dblclick", onDblClick);
  canvas.addEventListener("contextmenu", e => e.preventDefault());
  const unsub = store.subscribe(() => draw());
  // keep local view in sync if state zoom/pan changed externally (e.g. fit button)
  store.subscribe(s => { if (s.zoom !== view.zoom || s.panX !== view.panX || s.panY !== view.panY) { view = { zoom: s.zoom, panX: s.panX, panY: s.panY }; } });
  store.api = { fitView, zoomAt, setView, draw, cellAt };
  return () => { ro.disconnect(); unsub(); canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("pointerup", onUp); canvas.removeEventListener("pointercancel", onUp); canvas.removeEventListener("wheel", onWheel); canvas.removeEventListener("dblclick", onDblClick); };
}
