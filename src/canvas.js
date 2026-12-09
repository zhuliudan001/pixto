// Canvas view: rendering + pointer interaction for the bead grid
import { h } from "./ui.js";
import { COLOR_MAP } from "./colors.js";
import * as D from "./doc.js";
import * as A from "./state.js";
import { shapeCells, mirrorCells as mirrorList, keys } from "./shared.js";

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
  // 原图视图：把随工程保存的原图缩放进图纸范围（不参与网格与导出）
  let srcImg = { src: "", el: null };
  function sourceImage(src) {
    if (!src) return null;
    if (srcImg.src !== src) {
      const el = new Image();
      srcImg = { src, el: null };
      el.onload = () => { if (srcImg.src === src) { srcImg.el = el; draw(); } };
      el.src = src;
    }
    return srcImg.el;
  }
  function drawSource(o, cs, d) {
    const img = sourceImage(d.source.src), W = d.width * cs, H = d.height * cs;
    ctx.fillStyle = "#fff"; ctx.fillRect(o.x, o.y, W, H);
    if (img) {
      const k = Math.min(W / img.naturalWidth, H / img.naturalHeight);
      const w = img.naturalWidth * k, hh = img.naturalHeight * k, smooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, o.x + (W - w) / 2, o.y + (H - hh) / 2, w, hh);
      ctx.imageSmoothingEnabled = smooth;
    }
    ctx.strokeStyle = "rgba(17,24,39,.25)"; ctx.lineWidth = 1;
    ctx.strokeRect(o.x + .5, o.y + .5, W - 1, H - 1);
  }

  function draw() {
    const s = state(), d = s.history.present, r = canvas.getBoundingClientRect();
    applyCursor();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BG; ctx.fillRect(0, 0, r.width, r.height);
    const cs = cellSize(), o = origin(), W = d.width * cs, H = d.height * cs;
    if (s.view === "source" && d.source) { drawSource(o, cs, d); return; }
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
      if (s.gridMinor) {
        ctx.beginPath();
        for (let x = 0; x <= d.width; x++) { const px = Math.round(o.x + x * cs) + .5; ctx.moveTo(px, o.y); ctx.lineTo(px, o.y + H); }
        for (let y = 0; y <= d.height; y++) { const py = Math.round(o.y + y * cs) + .5; ctx.moveTo(o.x, py); ctx.lineTo(o.x + W, py); }
        ctx.stroke();
      }
      // 5-cell emphasis (also the only grid when minor lines are off)
      ctx.strokeStyle = s.gridMinor ? "rgba(0,0,0,0.32)" : "rgba(0,0,0,0.42)"; ctx.beginPath();
      for (let x = 0; x <= d.width; x += 5) { const px = Math.round(o.x + x * cs) + .5; ctx.moveTo(px, o.y); ctx.lineTo(px, o.y + H); }
      for (let y = 0; y <= d.height; y += 5) { const py = Math.round(o.y + y * cs) + .5; ctx.moveTo(o.x, py); ctx.lineTo(o.x + W, py); }
      ctx.stroke();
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
    if (s.strokePreview || s.shapeDraft) {
      const p = s.shapeDraft ? { cells: shapeCells(s.shapeDraft, d.width, d.height), id: s.shapeDraft.id } : s.strokePreview, col = p.id ? COLOR_MAP.get(p.id) : null;
      for (const c of p.cells) {
        const px = o.x + c.x * cs, py = o.y + c.y * cs;
        if (c.id && col) { ctx.globalAlpha = .6; ctx.fillStyle = col.hex; ctx.fillRect(px, py, cs, cs); ctx.globalAlpha = 1; }
        else { ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.fillRect(px, py, cs, cs); }
      }
    }
    // mirror axes (对称绘制辅助线)
    if (s.mode === "design" && (s.mirrorH || s.mirrorV)) {
      ctx.save(); ctx.strokeStyle = "rgba(239,68,68,0.6)"; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]);
      if (s.mirrorH) { const px = o.x + d.width * cs / 2; ctx.beginPath(); ctx.moveTo(px, o.y); ctx.lineTo(px, o.y + H); ctx.stroke(); }
      if (s.mirrorV) { const py = o.y + d.height * cs / 2; ctx.beginPath(); ctx.moveTo(o.x, py); ctx.lineTo(o.x + W, py); ctx.stroke(); }
      ctx.restore();
    }
    if (s.showRulers) drawRulers(o, cs, d);
  }

  function drawRulers(o, cs, d) {
    const stage = canvas.parentElement; if (!stage) return;
    const rh = stage.querySelector("canvas.ruler.h"), rv = stage.querySelector("canvas.ruler.v");
    if (!rh || !rv) return;
    const br = canvas.getBoundingClientRect(), hr = rh.getBoundingClientRect(), vr = rv.getBoundingClientRect();
    const dpr2 = window.devicePixelRatio || 1;
    const step = cs >= 16 ? 1 : (cs >= 6 ? 5 : 10);
    // horizontal ruler
    const hw = Math.max(1, Math.round(hr.width)), hh = Math.max(1, Math.round(hr.height));
    if (rh.width !== Math.round(hw * dpr2) || rh.height !== Math.round(hh * dpr2)) { rh.width = Math.round(hw * dpr2); rh.height = Math.round(hh * dpr2); }
    const hc = rh.getContext("2d"); hc.setTransform(dpr2, 0, 0, dpr2, 0, 0);
    hc.clearRect(0, 0, hw, hh);
    hc.strokeStyle = "#c7ccd4"; hc.fillStyle = "#6b7280"; hc.font = "9px system-ui,sans-serif"; hc.textAlign = "center"; hc.textBaseline = "top";
    const leftPage = br.left + o.x;
    for (let x = 0; x <= d.width; x += step) {
      const px = Math.round(leftPage + x * cs - hr.left) + .5;
      if (px < -20 || px > hw + 20) continue;
      hc.beginPath(); hc.moveTo(px, hh - 5); hc.lineTo(px, hh); hc.stroke();
      if (step === 1 || x % 5 === 0) hc.fillText(String(x), px, 1);
    }
    // vertical ruler
    const vw = Math.max(1, Math.round(vr.width)), vh = Math.max(1, Math.round(vr.height));
    if (rv.width !== Math.round(vw * dpr2) || rv.height !== Math.round(vh * dpr2)) { rv.width = Math.round(vw * dpr2); rv.height = Math.round(vh * dpr2); }
    const vc = rv.getContext("2d"); vc.setTransform(dpr2, 0, 0, dpr2, 0, 0);
    vc.clearRect(0, 0, vw, vh);
    vc.strokeStyle = "#c7ccd4"; vc.fillStyle = "#6b7280"; vc.font = "9px system-ui,sans-serif"; vc.textBaseline = "middle";
    const topPage = br.top + o.y;
    for (let y = 0; y <= d.height; y += step) {
      const py = Math.round(topPage + y * cs - vr.top) + .5;
      if (py < -20 || py > vh + 20) continue;
      vc.beginPath(); vc.moveTo(vw - 5, py); vc.lineTo(vw, py); vc.stroke();
      if (step === 1 || y % 5 === 0) { vc.save(); vc.translate(vw / 2, py); vc.rotate(-Math.PI / 2); vc.textAlign = "center"; vc.fillText(String(y), 0, 0); vc.restore(); }
    }
  }
  // set canvas cursor per active tool / interaction
  function applyCursor() {
    const s = state(); let c = "default";
    if (s.view === "source") { canvas.style.cursor = drag && drag.kind === "pan" ? "grabbing" : "grab"; return; }
    if (drag && drag.kind === "pan") c = "grabbing";
    else if (keys.space) c = "grab";
    else if (keys.alt && s.tool !== "select") c = "copy";
    else if (s.mode === "assembly") c = "pointer";
    else if (s.tool === "hand") c = "grab";
    else if (s.tool === "eyedropper") c = "copy";
    else if (s.tool === "pen" || s.tool === "eraser" || s.tool === "select" || s.tool === "fill" || s.tool === "replace" || s.tool === "deleteColor") c = "crosshair";
    canvas.style.cursor = c;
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
  function mirrorCells(cell) { const s = state(), d = s.history.present; return mirrorList(cell, s.mirrorH, s.mirrorV, d.width, d.height); }

  function paintAt(cell) {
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

  // pen: previous click {x,y,time,under}; a second click on the same bead within 350ms fills that bead's region
  let lastTap = null, selTap = null;
  // abandon an in-progress drag (second finger, …): commit what was drawn, drop previews
  function endDrag(d) {
    if (!d) return;
    clearTimeout(d.t); clearTimeout(d.t0);
    if (d.kind === "paint" || (d.kind === "select" && d.lifted)) store.set(st => A.endStroke(st));
    else if (d.kind === "select" || d.kind === "shape") store.set(st => ({ ...st, strokePreview: null }));
  }
  const underAt = cell => D.flatten(state().history.present)[cell.y]?.[cell.x] ?? null;
  function pick(cell) { const id = underAt(cell); if (id) { store.set(st => A.setColor(st, id)); store.set(st => A.toast(st, `已吸取 ${id}`, "ok")); } }
  function replaceAt(cell) { const from = underAt(cell); if (from) store.set(st => A.replaceColorEverywhere(st, from, st.colorId)); }
  // 3×3 similar-colour popup; with the replace tool picking a colour recolours the bead under the cursor
  function openGrid(cell) {
    const s = state(), under = underAt(cell);
    store.set(st => A.openColorGrid(st, cell.x, cell.y, under ?? st.colorId, s.tool === "replace" ? "replace" : "pick"));
  }
  function shapeDraftOf(st, x0, y0, x1, y1) { return { mode: st.brushMode, x0, y0, x1, y1, filled: false, ratio: false, id: st.tool === "eraser" ? null : st.colorId }; }
  // press inside the selection → drag moves it; solid mode / +/− arms pick instead
  function selectPress(s, cell, op) { return { kind: "select", start: cell, moved: false, op, dx: 0, dy: 0, move: op === "replace" && s.selMode !== "solid" && !!s.selection?.[cell.y]?.[cell.x] }; }
  // click with the select tool. inside = plain click on the existing selection
  function pickSelect(cell, op, inside) {
    const s = state(), under = underAt(cell);
    if (!under) { if (op === "replace") store.set(st => A.clearSelection(st)); return; }
    if (inside) { store.set(st => s.selMode === "solid" ? A.selectContour(st, cell.x, cell.y) : A.clearSelection(st)); return; }
    if (op !== "replace") { // +/−: one click = one bead, a second click on the same bead = its same-colour region
      const again = !!selTap && selTap.x === cell.x && selTap.y === cell.y && Date.now() - selTap.time < 320;
      selTap = again ? null : { x: cell.x, y: cell.y, time: Date.now() };
      store.set(st => A[again ? "selectContour" : "selectCell"](st, cell.x, cell.y, op));
      return;
    }
    if (s.selMode === "rect") return;
    store.set(st => s.selMode === "solid" ? A.selectContour(st, cell.x, cell.y) : A.selectBlob(st, cell.x, cell.y));
  }
  // touch long-press: select = same-colour region; pen/eraser on a bead = colour grid; elsewhere = context menu
  function longPressAction(e, cell) {
    const s = state(), under = underAt(cell);
    endDrag(drag); drag = null; longPress = true;
    if (s.tool === "select") { if (under) store.set(st => A.selectContour(st, cell.x, cell.y)); }
    else if (under || s.tool === "replace") openGrid(cell);
    else openContextMenu(e, cell);
  }

  function onDown(e) {
    canvas.focus();
    if (e.pointerType === "touch") {
      touches.set(e.pointerId, pointerPos(e));
      if (touches.size === 2) { // second finger: abort any stroke/selection in progress, start pinch
        endDrag(drag); drag = null;
        canvas.releasePointerCapture?.(e.pointerId);
        pinchAnchor();
        return;
      }
      if (touches.size > 2) return;
    }
    const p = pointerPos(e), s = state(), cell = cellAt(p.x, p.y);
    canvas.setPointerCapture?.(e.pointerId);
    if (s.colorGrid) store.set(st => A.closeColorGrid(st));
    if (s.view === "source") { drag = { kind: "pan", sx: p.x, sy: p.y, px: view.panX, py: view.panY, moved: false }; return; }
    const wantPan = s.mode === "design" && (keys.space || s.tool === "hand" || e.button === 1 || (e.button === 2 && s.tool !== "select") || e.ctrlKey || e.metaKey);
    if (wantPan) { drag = { kind: "pan", sx: p.x, sy: p.y, px: view.panX, py: view.panY, moved: false, ctx: e.button === 2 }; return; }
    if (s.mode === "assembly") {
      if (e.button === 0) store.set(st => A.toggleAssemblyCell(st, cell.x, cell.y));
      else { const id = underAt(cell); if (id) store.set(st => A.setAssemblySelected(st, id)); }
      return;
    }
    if (keys.alt && e.button === 0 && s.tool !== "select") { pick(cell); return; } // Alt = temporary eyedropper
    if (s.shapeDraft) { // pending shape: drag inside it to move, press elsewhere to cancel
      const d = s.shapeDraft, r = normRect(d);
      if (cell.x >= r.x && cell.x < r.x + r.w && cell.y >= r.y && cell.y < r.y + r.h) drag = { kind: "moveShape", start: cell, dx: 0, dy: 0 };
      else store.set(st => A.cancelShape(st));
      return;
    }
    if (e.pointerType === "touch" && ["pen", "eraser", "select", "replace"].includes(s.tool)) { // no right button on touch: hold still → long-press action
      drag = { kind: "pending", cell, op: e.shiftKey ? "add" : e.altKey ? "subtract" : "replace", t: setTimeout(() => longPressAction(e, cell), 450) }; return;
    }
    switch (s.tool) {
      case "hand": drag = { kind: "pan", sx: p.x, sy: p.y, px: view.panX, py: view.panY, moved: false }; break;
      case "pen": case "eraser":
        if (s.brushMode === "free") {
          const under = underAt(cell);
          if (s.tool === "pen" && lastTap && lastTap.x === cell.x && lastTap.y === cell.y && Date.now() - lastTap.time < 350 && lastTap.under !== s.colorId) { // second click on the same bead → fill the region of its previous colour
            const from = lastTap.under; lastTap = null; drag = null;
            store.set(st => A.fillRegion(st, cell.x, cell.y, from, st.colorId)); break;
          }
          lastTap = { x: cell.x, y: cell.y, time: Date.now(), under };
          store.set(st => A.beginStroke(st)); paintAt(cell); drag = { kind: "paint", last: cell };
          drag.t0 = setTimeout(() => { // mouse: hold still 500ms → similar-colour grid (keeps what was painted)
            if (drag && drag.kind === "paint" && drag.last.x === cell.x && drag.last.y === cell.y) { endDrag(drag); drag = null; longPress = true; openGrid(cell); }
          }, 500);
        } else drag = { kind: "shape", start: cell };
        break;
      case "fill": { const target = underAt(cell); if (target !== s.colorId) store.set(st => A.fillRegion(st, cell.x, cell.y, target, st.colorId)); break; }
      case "select":
        if (e.button === 2) store.set(st => A.selectContour(st, cell.x, cell.y));
        else drag = selectPress(s, cell, e.shiftKey || s.selArm === "add" ? "add" : e.altKey || s.selArm === "subtract" ? "subtract" : "replace");
        break;
      case "eyedropper": pick(cell); break;
      case "replace": drag = { kind: "replace", cell, t0: setTimeout(() => { if (drag && drag.kind === "replace") { drag = null; longPress = true; openGrid(cell); } }, 500) }; break;
      case "deleteColor": { const id = underAt(cell); if (id) store.set(st => A.deleteColorEverywhere(st, id)); else store.set(st => A.toast(st, "该位置没有珠子", "warn")); break; }
    }
  }

  function onMove(e) {
    if (e.pointerType === "touch" && touches.has(e.pointerId)) {
      touches.set(e.pointerId, pointerPos(e));
      if (touches.size >= 2) { pinchMove(); return; }
      if (pinchStart) return; // one finger still down after a pinch: don't resume painting until all fingers lift
    }
    const p = pointerPos(e), s = state(), cell = cellAt(p.x, p.y);
    if (drag && drag.kind === "pending") { // finger moved before the long-press fired → promote to the tool's normal drag
      clearTimeout(drag.t); const d = drag; drag = null;
      if (s.tool === "select") drag = { ...selectPress(s, d.cell, d.op), moved: false, move: false };
      else if (s.tool === "pen" || s.tool === "eraser") {
        if (s.brushMode === "free") { store.set(st => A.beginStroke(st)); paintAt(d.cell); paintAt(cell); drag = { kind: "paint", last: cell }; }
        else drag = { kind: "shape", start: d.cell };
      }
      return;
    }
    if (!drag) {
      if (s.view === "source") return;
      if (!e.pointerType || e.pointerType === "mouse") if (s.hoverCell?.x !== cell.x || s.hoverCell?.y !== cell.y) store.set(st => ({ ...st, hoverCell: cell }));
      return;
    }
    switch (drag.kind) {
      case "pan": { const dx = p.x - drag.sx, dy = p.y - drag.sy; if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true; setView(view.zoom, drag.px + dx, drag.py + dy); break; }
      case "paint": {
        clearTimeout(drag.t0);
        // interpolate from last cell to current cell
        const cells = [], id = s.tool === "eraser" ? null : s.colorId, sz = s.brushSize, half = Math.floor(sz / 2);
        const x0 = drag.last.x, y0 = drag.last.y, x1 = cell.x, y1 = cell.y;
        const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
        for (let i = 1; i <= steps; i++) { const x = Math.round(x0 + (x1 - x0) * i / steps), y = Math.round(y0 + (y1 - y0) * i / steps); for (let dy = 0; dy < sz; dy++) for (let dx = 0; dx < sz; dx++) for (const m of mirrorCells({ x: x + dx - half, y: y + dy - half })) cells.push({ x: m.x, y: m.y, id }); }
        if (cells.length) store.set(st => A.paintCells(st, cells));
        drag.last = cell; break;
      }
      case "shape": {
        const doc = s.history.present;
        store.set(st => ({ ...st, strokePreview: { cells: shapeCells({ mode: st.brushMode, x0: drag.start.x, y0: drag.start.y, x1: cell.x, y1: cell.y }, doc.width, doc.height), id: s.tool === "eraser" ? null : s.colorId } }));
        break;
      }
      case "select": {
        if (!drag.moved && (cell.x !== drag.start.x || cell.y !== drag.start.y)) drag.moved = true;
        if (!drag.moved) break;
        const dx = cell.x - drag.start.x - drag.dx, dy = cell.y - drag.start.y - drag.dy;
        if (drag.move) { // drag the selection: lift once it really moves, so a plain click can still deselect
          if (dx || dy) { if (!drag.lifted) { drag.lifted = true; store.set(st => A.beginStroke(st)); } drag.dx += dx; drag.dy += dy; store.set(st => A.moveSelectionBy(st, dx, dy)); }
        } else store.set(st => A.selectRect(st, drag.start.x, drag.start.y, cell.x, cell.y, drag.op));
        break;
      }
      case "moveShape": {
        const dx = cell.x - drag.start.x - drag.dx, dy = cell.y - drag.start.y - drag.dy;
        if (dx || dy) { drag.dx += dx; drag.dy += dy; const d = s.shapeDraft; store.set(st => A.patchShapeDraft(st, { x0: d.x0 + dx, y0: d.y0 + dy, x1: d.x1 + dx, y1: d.y1 + dy })); }
        break;
      }
    }
  }

  function onUp(e) {
    if (e.pointerType === "touch") {
      const wasPinch = !!pinchStart;
      touches.delete(e.pointerId);
      if (touches.size < 2) pinchStart = null;
      if (wasPinch) { if (touches.size === 1 && drag && drag.kind !== "pan") { endDrag(drag); drag = null; } return; } // swallow the lift after a pinch
      if (longPress) { longPress = false; return; } // long-press action already ran; don't treat the lift as a tap
    }
    const p = pointerPos(e), cell = cellAt(p.x, p.y), st = state();
    if (!drag) return;
    const d = drag; drag = null;
    clearTimeout(d.t); clearTimeout(d.t0);
    if (d.kind === "pending") { // short tap: run the tool at the touch-down cell
      if (st.tool === "select") pickSelect(d.cell, d.op, d.op === "replace" && st.selMode !== "solid" && !!st.selection?.[d.cell.y]?.[d.cell.x]);
      else if (st.tool === "replace") replaceAt(d.cell);
      else if (st.brushMode === "free") store.set(x => A.endStroke(A.paintCells(A.beginStroke(x), paintCellsAt(d.cell))));
      else store.set(x => ({ ...x, shapeDraft: shapeDraftOf(x, d.cell.x, d.cell.y, d.cell.x, d.cell.y) }));
      return;
    }
    switch (d.kind) {
      case "pan": if (d.ctx) openContextMenu(e, cell); break;
      case "paint": store.set(x => A.endStroke(x)); break;
      case "replace": replaceAt(d.cell); break;
      case "shape": store.set(x => ({ ...x, strokePreview: null, shapeDraft: shapeDraftOf(x, d.start.x, d.start.y, cell.x, cell.y) })); break;
      case "select":
        if (d.move) { if (d.lifted) store.set(x => A.endStroke(x)); else pickSelect(d.start, "replace", true); break; } // clicked on the selection without dragging
        if (!d.moved) pickSelect(d.start, d.op);
        break;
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
    store.set(st => ({ ...st, contextMenu: { x: e.clientX, y: e.clientY, cell, items, at: Date.now() } }));
  }

  function onWheel(e) { e.preventDefault(); const p = pointerPos(e); zoomAt(p.x, p.y, Math.exp(-e.deltaY * .002)); }
  function onDblClick(e) { e.preventDefault(); if (state().tool === "hand") fitView(); } // with the pen a double-click fills a region (see onDown)

  let fitted = false;
  const ro = new ResizeObserver(() => {
    resize();
    // fit once, after the canvas has its real CSS size (the first callback can fire with the default 300x150 box)
    if (!fitted && canvas.clientWidth > 300) { fitted = true; requestAnimationFrame(() => { resize(); fitView(); }); }
  });
  ro.observe(canvas);
  const onPD = e => { onDown(e); applyCursor(); };
  const onPU = e => { onUp(e); applyCursor(); };
  const onPC = e => { onUp(e); applyCursor(); };
  const onPL = () => { if (!drag) store.set(st => st.hoverCell ? { ...st, hoverCell: null } : st); applyCursor(); };
  const onCM = e => e.preventDefault();
  canvas.addEventListener("pointerdown", onPD);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onPU);
  canvas.addEventListener("pointercancel", onPC);
  canvas.addEventListener("pointerleave", onPL);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("dblclick", onDblClick);
  canvas.addEventListener("contextmenu", onCM);
  const unsub = store.subscribe(() => { draw(); applyCursor(); });
  // keep local view in sync if state zoom/pan changed externally (e.g. fit button)
  store.subscribe(s => { if (s.zoom !== view.zoom || s.panX !== view.panX || s.panY !== view.panY) { view = { zoom: s.zoom, panX: s.panX, panY: s.panY }; } });
  store.api = { fitView, zoomAt, setView, draw, cellAt, cellRect: (x, y) => { const o = origin(), cs = cellSize(); return { x: o.x + x * cs, y: o.y + y * cs, size: cs }; }, menuAt: (clientX, clientY) => { const p = pointerPos({ clientX, clientY }); openContextMenu({ preventDefault() {} }, cellAt(p.x, p.y)); } };
  return () => { ro.disconnect(); unsub(); for (const [t, fn] of [["pointerdown", onPD], ["pointermove", onMove], ["pointerup", onPU], ["pointercancel", onPC], ["pointerleave", onPL], ["wheel", onWheel], ["dblclick", onDblClick], ["contextmenu", onCM]]) canvas.removeEventListener(t, fn); };
}
