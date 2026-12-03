// Export renderer: bead chart PNG with color legend
import { COLORS, COLOR_MAP } from "./colors.js";

const TITLE_LOGO = "https://img.alicdn.com/imgextra/i1/54583634/O1CN01RQ0Ti91ciQPZ2JaqN_!!54583634.png";
const BRAND_RED = "#dd3527";

function loadImage(src) {
  return new Promise(res => { const i = new Image(); i.crossOrigin = "Anonymous"; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
}

function countColors(grid) {
  const m = new Map();
  for (const row of grid) for (const c of row) if (c) m.set(c, (m.get(c) || 0) + 1);
  return m;
}

function sortIds(ids, counts, sortBy) {
  if (sortBy === "count") {
    ids.sort((a, b) => { const ca = counts.get(a) || 0, cb = counts.get(b) || 0; if (cb !== ca) return cb - ca; return a.localeCompare(b, undefined, { numeric: true }); });
  } else ids.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return ids;
}

/**
 * renderExport: draw bead chart
 * opts: { resolution:"2K"|"4K"|"8K", showAuthor, author, watermark, wmText, showNumbers, showGrid, gridFreq,
 *         showShadow, showCoordinates, showQR, qrText, sortBy }
 */
export async function renderExport(grid, opts) {
  const { resolution = "2K", showAuthor = false, author = "", watermark = false, wmText = "", showNumbers = true, showGrid = true, gridFreq = 0, showShadow = false, showCoordinates = true, showQR = false, qrText = "", sortBy = "count" } = opts;
  const logo = await loadImage(TITLE_LOGO);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const counts = countColors(grid);
  let total = 0; counts.forEach(v => total += v);
  const ids = sortIds([...counts.keys()], counts, sortBy);
  const hasLegend = ids.length > 0;
  const W = resolution === "4K" ? 3584 : resolution === "8K" ? 7680 : 2048;
  const scale = W / 2048;
  const margin = Math.round(W * .05), headerH = Math.round(W * .054);
  const cols = grid[0]?.length || 0, rows = grid.length;
  const coordPad = showCoordinates ? Math.round(W * .025) : 0;
  const inner = W - 2 * margin;
  const avail = inner - (showCoordinates ? coordPad * 2 : 0);
  const cell = Math.max(1, Math.floor(avail / cols));
  const drawW = cols * cell, drawH = rows * cell;
  let inset = 0; if (cols === 52 && rows === 52) inset = 1; else if (cols === 104 && rows === 104) inset = 2;
  const ox = margin + coordPad, oy = headerH + margin + coordPad;
  const fs = Math.max(14, Math.round(W / 80));
  const swatch = Math.round(fs * 2.4), swatchR = Math.round(swatch * .22), idFont = Math.round(fs * .9), cntFont = Math.round(fs * .75), gapX = Math.round(fs * 1.5), gapY = Math.round(fs * 1.8);
  const legendTitleH = Math.round(W * .04), titleFs = Math.round(fs * 1.8), titleSub = Math.round(fs * 1.32);
  const titleBlock = titleFs + titleSub;
  const rowStep = swatch + Math.round(cntFont * 1.4) + gapY;
  let perRow = 0, legendRows = 0, legendH = 0;
  if (hasLegend) { perRow = Math.floor((inner + gapX) / (swatch + gapX)); if (perRow < 1) perRow = 1; legendRows = Math.ceil(ids.length / perRow); legendH = legendRows * rowStep; }
  let qrSize = 0, qrBlock = 0;
  if (showQR) { qrSize = Math.round(W * .1); qrBlock = qrSize + Math.round(fs * 2.2); }
  const footPad = Math.round(W * .02);
  const bodyH = oy + drawH + (hasLegend ? legendTitleH + titleBlock + legendH : 0);
  let H = bodyH + (showQR ? footPad + qrBlock + Math.round(W * .03) : margin);

  canvas.width = W; canvas.height = H;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = BRAND_RED; ctx.fillRect(0, 0, W, headerH);
  if (showAuthor && author.trim()) {
    ctx.fillStyle = "#ffffff"; ctx.font = `normal ${Math.round(headerH * .35)}px "Microsoft YaHei", sans-serif`;
    ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.fillText(`DESIGN BY: ${author.trim()}`, W - W * .03, headerH / 2 + headerH * .03);
  }
  if (logo) { const lw = W * .2, lh = lw * logo.naturalHeight / logo.naturalWidth; ctx.drawImage(logo, W * .02, (headerH - lh) / 2, lw, lh); }

  if (showShadow) {
    const sc = document.createElement("canvas"); sc.width = drawW; sc.height = drawH;
    const sx = sc.getContext("2d"); sx.fillStyle = "#000";
    grid.forEach((row, y) => row.forEach((c, x) => { if (c) sx.fillRect(x * cell, y * cell, cell, cell); }));
    const ang = 130 * Math.PI / 180, d = cell * .25, dx = d * Math.sin(ang), dy = d * -Math.cos(ang), off = 20000;
    ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = cell * .3; ctx.shadowOffsetX = off + ox + dx; ctx.shadowOffsetY = off + oy + dy;
    ctx.drawImage(sc, -off, -off); ctx.restore();
  }
  grid.forEach((row, y) => row.forEach((c, x) => { if (c) { const col = COLOR_MAP.get(c); if (col) { ctx.fillStyle = col.hex; ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell); } } }));

  const line = (x1, y1, x2, y2, w, style, dash = []) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineWidth = w; ctx.strokeStyle = style; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]); };
  const thin = Math.max(1, cell / 20), thick = Math.max(2, cell / 10);
  if (showGrid) {
    for (let x = 0; x <= cols; x++) line(ox + x * cell, oy, ox + x * cell, oy + drawH, thin, "rgba(229,231,235,0.5)");
    for (let y = 0; y <= rows; y++) line(ox, oy + y * cell, ox + drawW, oy + y * cell, thin, "rgba(229,231,235,0.5)");
  }
  if (showGrid && gridFreq > 0) {
    for (let x = inset; x <= cols - inset; x += gridFreq) { const major = (x - inset) % 10 === 0; line(ox + x * cell, oy + inset * cell, ox + x * cell, oy + (rows - inset) * cell, major ? thick : thin * 2, "rgba(107,114,128,0.8)", major ? [] : [cell / 2, cell / 2]); }
    for (let y = inset; y <= rows - inset; y += gridFreq) { const major = (y - inset) % 10 === 0; line(ox + inset * cell, oy + y * cell, ox + (cols - inset) * cell, oy + y * cell, major ? thick : thin * 2, "rgba(107,114,128,0.8)", major ? [] : [cell / 2, cell / 2]); }
  }
  if (showNumbers) {
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    grid.forEach((row, y) => row.forEach((c, x) => {
      if (!c) return; const col = COLOR_MAP.get(c); if (!col) return;
      const lum = (col.rgb.r * 299 + col.rgb.g * 587 + col.rgb.b * 114) / 1000;
      ctx.fillStyle = lum > 125 ? "#000" : "#fff"; ctx.font = `bold ${Math.floor(cell * .45)}px 'Inter', sans-serif`;
      ctx.fillText(c, ox + x * cell + cell / 2, oy + y * cell + cell / 2);
    }));
  }
  if (showCoordinates) {
    ctx.save(); ctx.fillStyle = "#6b7280"; ctx.font = `bold ${Math.floor(cell * .35)}px 'Inter', sans-serif`; ctx.textAlign = "center";
    const pad1 = cell * .2, pad2 = cell * .1;
    for (let x = 0; x <= cols; x++) { const px = ox + x * cell; ctx.textBaseline = "bottom"; ctx.fillText(String(x), px, oy - pad1 - pad2); ctx.textBaseline = "top"; ctx.fillText(String(x), px, oy + drawH + pad1 + pad2); }
    ctx.textBaseline = "middle";
    for (let y = 0; y <= rows; y++) { const py = oy + y * cell; ctx.textAlign = "right"; ctx.fillText(String(y), ox - pad1 - pad2, py); ctx.textAlign = "left"; ctx.fillText(String(y), ox + drawW + pad1 + pad2, py); }
    ctx.restore();
  }
  if (hasLegend) {
    const ty = oy + drawH + legendTitleH;
    ctx.fillStyle = "#7d7d7d"; ctx.font = `300 ${titleFs}px "Microsoft YaHei", sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillText(`MARD：${total} 颗`, W / 2, ty);
    const ly = ty + titleBlock;
    const n = Math.min(perRow, ids.length), lw = n * swatch + (n - 1) * gapX, lx = (W - lw) / 2;
    ids.forEach((id, i) => {
      const cnt = counts.get(id), col = COLOR_MAP.get(id);
      const x = lx + (i % perRow) * (swatch + gapX), y = ly + Math.floor(i / perRow) * rowStep;
      ctx.save(); ctx.fillStyle = col.hex; ctx.shadowColor = "rgba(0,0,0,0.15)"; ctx.shadowBlur = swatch * .15; ctx.shadowOffsetY = swatch * .08;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, swatch, swatch, swatchR); else ctx.rect(x, y, swatch, swatch); ctx.fill();
      ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.lineWidth = 1; ctx.strokeStyle = "rgba(0,0,0,0.08)"; ctx.stroke();
      const lum = (col.rgb.r * 299 + col.rgb.g * 587 + col.rgb.b * 114) / 1000;
      ctx.fillStyle = lum > 140 ? "#000000" : "#ffffff"; ctx.font = `bold ${idFont}px 'Inter', sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(id, x + swatch / 2, y + swatch / 2);
      ctx.fillStyle = "#374151"; ctx.font = `600 ${cntFont}px 'Inter', sans-serif`; ctx.textBaseline = "top"; ctx.fillText(String(cnt), x + swatch / 2, y + swatch + fs * .4);
      ctx.restore();
    });
  }
  if (showQR && qrText) {
    const qrData = await makeQr(qrText, qrSize);
    if (qrData) {
      const qi = await loadImage(qrData);
      if (qi) { const qy = bodyH + footPad, qx = (W - qrSize) / 2; ctx.drawImage(qi, qx, qy, qrSize, qrSize); ctx.fillStyle = "#1f2937"; ctx.font = `bold ${Math.round(fs * 1.8)}px "Microsoft YaHei", sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.fillText(qrText, W / 2, qy + qrSize + Math.round(fs * .5)); }
    }
  }
  if (watermark && wmText.trim()) {
    ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, drawW, drawH); ctx.clip(); ctx.fillStyle = "rgba(255,255,255,0.3)";
    const fsz = 20 * scale; ctx.font = `normal ${fsz}px "Microsoft YaHei", sans-serif`; ctx.rotate(-30 * Math.PI / 180);
    const t = wmText.trim(), stepX = ctx.measureText(t).width * 2.3, stepY = fsz * 3.8;
    for (let x = -W * 1.5; x < W * 2; x += stepX) for (let y = -H; y < H * 2.5; y += stepY) ctx.fillText(t, x, y);
    ctx.restore();
  }
  const blob = await new Promise(r => canvas.toBlob(r, "image/png", 1));
  return { dataUrl: canvas.toDataURL("image/png"), blob };
}

// ---------- minimal QR encoder (Byte mode, EC level M) ----------
// Implements the standard QR algorithm: Reed-Solomon, masking, format info.
const QR = (() => {
  const EC_M = { 1:[16,10],2:[28,16],3:[44,26],4:[64,36],5:[86,48],6:[108,64],7:[124,86],8:[154,102],9:[182,124],10:[216,144],11:[254,174],12:[290,198],13:[334,216],14:[365,240],15:[415,280],16:[467,308],17:[523,348],18:[589,384],19:[647,432],20:[721,480],21:[795,528],22:[861,588],23:[932,650],24:[1006,700],25:[1094,750],26:[1174,804],27:[1276,868],28:[1370,924],29:[1468,992],30:[1531,1026],31:[1631,1104],32:[1725,1136],33:[1812,1204],34:[1912,1260],35:[1992,1316],36:[2102,1392],37:[2216,1452],38:[2334,1536],39:[2466,1620],40:[2620,1800] };
  const EC_BLOCKS_M = { 1:[1,0,0],2:[1,0,0],3:[1,0,0],4:[1,0,0],5:[1,0,0],6:[2,0,0],7:[2,0,0],8:[2,0,0],9:[2,0,0],10:[2,2,1],11:[4,0,0],12:[2,4,1],13:[4,1,0],14:[2,4,1],15:[4,2,0],16:[4,4,0],17:[6,2,0],18:[4,4,1],19:[6,5,0],20:[6,4,1],21:[8,4,0],22:[10,2,0],23:[8,6,1],24:[8,4,2],25:[12,4,1],26:[10,6,2],27:[16,6,1],28:[12,10,1],29:[16,8,2],30:[12,10,3],31:[16,12,2],32:[18,12,2],33:[16,16,2],34:[18,16,3],35:[20,16,3],36:[24,20,4],37:[20,24,4],38:[22,24,5],39:[26,24,4],40:[24,28,5] };
  const ALIGN = [[0,0,0],[0,0,0],[6,18,0],[6,22,0],[6,26,0],[6,30,0],[6,34,0],[6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],[6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],[6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],[6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],[6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]];
  const GF = new Uint8Array(512); { let x = 1; for (let i = 0; i < 255; i++) { GF[i] = x; GF[i + 255] = x; x <<= 1; if (x & 0x100) x ^= 0x11d; } }
  const LOG = new Uint8Array(256); for (let i = 0; i < 255; i++) LOG[GF[i]] = i;
  const mul = (a, b) => (a && b) ? GF[LOG[a] + LOG[b]] : 0;
  function rsGen(n) { let g = [1]; for (let i = 0; i < n; i++) { const ng = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { ng[j] ^= g[j]; ng[j + 1] ^= mul(g[j], GF[i]); } g = ng; } return g; }
  function rsEncode(data, n) { const gen = rsGen(n); const buf = new Array(data.length + n).fill(0); data.forEach((d, i) => buf[i] = d); for (let i = 0; i < data.length; i++) { const c = buf[i]; if (c) for (let j = 0; j < gen.length; j++) buf[i + j] ^= mul(gen[j], c); } return buf.slice(data.length); }
  function makeData(text, ver) {
    const bytes = new TextEncoder().encode(text);
    const [total, dc] = EC_M[ver]; const [g1, g2, g3] = EC_BLOCKS_M[ver];
    let bits = "0100", len = bytes.length;
    if (ver < 10) bits += len.toString(2).padStart(8, "0"); else bits += len.toString(2).padStart(16, "0");
    for (const b of bytes) bits += b.toString(2).padStart(8, "0");
    const cap = dc * 8; bits = bits.slice(0, cap); bits += "0000"; while (bits.length % 8) bits += "0";
    const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8), 2));
    for (let pad = 0xec; data.length < dc; pad ^= 0xec ^ 0x11) data.push(pad);
    const ecPer = (total - dc) / g1;
    const blocks = []; const shortLen = Math.floor(dc / g1), longCount = dc % g1; let off = 0;
    for (let i = 0; i < g1; i++) { const len = shortLen + (i < longCount ? 1 : 0); blocks.push({ data: data.slice(off, off + len), ec: [] }); off += len; }
    blocks.forEach(b => b.ec = rsEncode(b.data, ecPer));
    const out = [];
    const maxLen = Math.max(...blocks.map(b => b.data.length));
    for (let i = 0; i < maxLen; i++) for (const b of blocks) if (i < b.data.length) out.push(b.data[i]);
    for (let i = 0; i < ecPer; i++) for (const b of blocks) out.push(b.ec[i]);
    return out;
  }
  function buildMatrix(ver, data) {
    const n = ver * 4 + 17, m = Array.from({ length: n }, () => new Array(n).fill(null)), fn = Array.from({ length: n }, () => new Array(n).fill(false));
    const set = (x, y, v) => { m[y][x] = v; fn[y][x] = true; };
    const finder = (cx, cy) => { for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 0 ? (d === 1 || d === 3) : true); } };
    finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
    for (let i = 8; i < n - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
    const al = ALIGN[ver]; al.forEach((cy) => al.forEach((cx) => { if (fn[cy][cx]) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
    if (ver >= 7) { const bits = ver; for (let i = 0; i < 18; i++) { const b = ((bits >> i) & 1) === 1; const x = i < 6 ? i : i < 9 ? i + 1 : n - 15 + i; set(x, n - 11, b); set(n - 11, x, b); } }
    let idx = 0; const totalBits = data.length * 8;
    for (let right = n - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let k = 0; k < n; k++) { const y = k, x = right; for (const c of [x, x - 1]) { if (fn[y][c]) continue; let v = false; if (idx < totalBits) v = ((data[idx >> 3] >> (7 - (idx & 7))) & 1) === 1; idx++; m[y][c] = v; } } }
    return { m, n, fn };
  }
  function mask(m, n, fn, pattern) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (fn[y][x]) continue; let inv = false; switch (pattern) { case 0: inv = (x + y) % 2 === 0; break; case 1: inv = y % 2 === 0; break; case 2: inv = x % 3 === 0; break; case 3: inv = (x + y) % 3 === 0; break; case 4: inv = (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0; break; case 5: inv = (x * y) % 2 + (x * y) % 3 === 0; break; case 6: inv = ((x * y) % 2 + (x * y) % 3) % 2 === 0; break; case 7: inv = ((x + y) % 2 + (x * y) % 3) % 2 === 0; break; } if (inv) m[y][x] = !m[y][x]; }
  }
  function addFormat(m, n, pattern) {
    const fmt = (pattern << 3) | 1; let d = fmt; for (let i = 0; i < 10; i++) d = (d << 1) ^ ((d >> 9) * 0x537); const bits = ((fmt << 10) | d) ^ 0x5412;
    for (let i = 0; i < 15; i++) { const b = ((bits >> i) & 1) === 1; const r = i < 6 ? i : i < 8 ? i + 1 : n - 15 + i; m[8][n - 1 - r] = b; if (i < 8) m[r][8] = b; else m[n - 15 + i][8] = b; } m[n - 8][8] = true;
  }
  function penalty(m, n) { let s = 0; for (let y = 0; y < n; y++) { let run = 1; for (let x = 1; x < n; x++) { if (m[y][x] === m[y][x - 1]) { run++; if (run === 5) s += 3; else if (run > 5) s++; } else run = 1; } } for (let x = 0; x < n; x++) { let run = 1; for (let y = 1; y < n; y++) { if (m[y][x] === m[y - 1][x]) { run++; if (run === 5) s += 3; else if (run > 5) s++; } else run = 1; } } return s; }
  function encode(text) {
    const bytes = new TextEncoder().encode(text).length;
    let ver = 1; while (ver <= 40 && EC_M[ver][1] < bytes + 2 + (ver < 10 ? 0 : 1)) ver++;
    if (ver > 40) return null;
    const data = makeData(text, ver); const { m, n, fn } = buildMatrix(ver, data);
    let best = null, bestP = Infinity;
    for (let p = 0; p < 8; p++) { const mm = m.map(r => r.slice()); mask(mm, n, fn, p); addFormat(mm, n, p); const pen = penalty(mm, n); if (pen < bestP) { bestP = pen; best = mm; } }
    return { m: best, n };
  }
  return { encode };
})();

function makeQr(text, size) {
  const q = QR.encode(text); if (!q) return null;
  const c = document.createElement("canvas"); const margin = 4, n = q.n + margin * 2; const px = Math.max(1, Math.floor(size / n));
  c.width = c.height = n * px; const ctx = c.getContext("2d"); ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height); ctx.fillStyle = "#1f2937";
  for (let y = 0; y < q.n; y++) for (let x = 0; x < q.n; x++) if (q.m[y][x]) ctx.fillRect((x + margin) * px, (y + margin) * px, px, px);
  return c.toDataURL("image/png");
}

export async function downloadBlob(blob, name) {
  // Phones: the share sheet is the reliable path (iOS Safari ignores `download`); desktop keeps the plain download.
  const file = new File([blob], name, { type: blob.type });
  const touch = window.matchMedia("(hover: none) and (pointer: coarse)").matches; // Windows exposes Web Share too — only use it on real touch devices
  if (touch && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === "AbortError") return; } }
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = name; a.style.display = "none"; document.body.appendChild(a); a.click();
  setTimeout(() => { document.body.contains(a) && document.body.removeChild(a); setTimeout(() => URL.revokeObjectURL(url), 30000); }, 500);
}

export function gridToVox(grid) {
  const rows = grid.length, cols = grid[0]?.length || 0, idx = new Map(); COLORS.forEach((c, i) => idx.set(c.id, i + 1));
  const vox = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const c = grid[y][x]; if (c) { const ci = idx.get(c); if (ci) vox.push({ x, y: rows - 1 - y, z: 0, ci }); } }
  const n = vox.length, sizeChunk = 12, xyzChunk = 12 + n * 4, rgbaChunk = 12 + 256 * 4, content = sizeChunk + xyzChunk + rgbaChunk, total = 20 + content;
  const buf = new ArrayBuffer(total), v = new DataView(buf); let o = 0;
  const w = s => { for (let i = 0; i < s.length; i++) v.setUint8(o++, s.charCodeAt(i)); };
  w("VOX "); v.setUint32(o, 150, true); o += 4; w("MAIN"); v.setUint32(o, 0, true); o += 4; v.setUint32(o, content, true); o += 4;
  w("SIZE"); v.setUint32(o, 12, true); o += 4; v.setUint32(o, 0, true); o += 4; v.setUint32(o, cols, true); o += 4; v.setUint32(o, rows, true); o += 4; v.setUint32(o, 1, true); o += 4;
  w("XYZI"); v.setUint32(o, n * 4, true); o += 4; v.setUint32(o, 0, true); o += 4; v.setUint32(o, n, true); o += 4;
  vox.forEach(p => { v.setUint8(o++, p.x); v.setUint8(o++, p.y); v.setUint8(o++, p.z); v.setUint8(o++, p.ci); });
  w("RGBA"); v.setUint32(o, 1024, true); o += 4; v.setUint32(o, 0, true); o += 4;
  for (let i = 0; i < 256; i++) { if (i < COLORS.length) { const c = COLORS[i].rgb; v.setUint8(o++, c.r); v.setUint8(o++, c.g); v.setUint8(o++, c.b); v.setUint8(o++, 255); } else { v.setUint32(o, 0, true); o += 4; } }
  return new Blob([buf], { type: "application/octet-stream" });
}
