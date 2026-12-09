// Shared wiring between view modules (avoids app ↔ dialogs cycle)
export const storeRef = { get: () => null, set: () => {}, subscribe: () => () => {}, api: null };
/** modifier keys held right now (Space = temporary hand, Alt = temporary eyedropper); set by main.js, read by canvas.js */
export const keys = { space: false, alt: false };

export function openFile(accept, onFile) {
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = accept;
  if (/^image/.test(accept)) inp.setAttribute("capture", "environment"); // phone: offer camera
  inp.onchange = () => { if (inp.files[0]) onFile(inp.files[0]); };
  inp.click();
}
export function fileToDataUrl(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); }); }
export function downloadText(text, name, type = "application/json") {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** cells of a line / rect / ellipse draft {x0,y0,x1,y1,filled,ratio,mode}, clipped to a w×h board; ratio = square box */
export function shapeCells(d, w, h) {
  let { x0, y0, x1, y1 } = d; const cells = [];
  const put = (x, y) => { if (x >= 0 && y >= 0 && x < w && y < h) cells.push({ x, y }); };
  if (d.ratio && d.mode !== "line") { const m = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); x1 = x0 + (x1 < x0 ? -1 : 1) * m; y1 = y0 + (y1 < y0 ? -1 : 1) * m; }
  if (d.mode === "line") {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let err = dx + dy, x = x0, y = y0;
    for (;;) { put(x, y); if (x === x1 && y === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x += sx; } if (e2 <= dx) { err += dx; y += sy; } }
  } else if (d.mode === "rect") {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) if (d.filled || y === y0 || y === y1 || x === x0 || x === x1) put(x, y);
  } else {
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1), minY = Math.min(y0, y1), maxY = Math.max(y0, y1), cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, rx = (maxX - minX) / 2 + .25, ry = (maxY - minY) / 2 + .25;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const dd = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2, edge = Math.max(0, 1 - 2.2 / Math.min(rx, ry));
      if (d.filled ? dd <= 1 : dd <= 1 && dd >= edge) put(x, y);
    }
  }
  return cells;
}
/** the cell plus its mirror images (mirror painting) */
export function mirrorCells(cell, mirrorH, mirrorV, w, h) {
  const out = [{ x: cell.x, y: cell.y }], mx = w - 1 - cell.x, my = h - 1 - cell.y;
  if (mirrorH && mx !== cell.x) out.push({ x: mx, y: cell.y });
  if (mirrorV && my !== cell.y) out.push({ x: cell.x, y: my });
  if (mirrorH && mirrorV && (mx !== cell.x || my !== cell.y)) out.push({ x: mx, y: my });
  return out;
}
