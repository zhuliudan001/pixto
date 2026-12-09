// Dialogs: export, import, crop, resize, new, shortcuts
import { h } from "./ui.js";
import { icon } from "./icons.js";
import { COLORS, COLOR_MAP, allowedColorIds, convertImage, detectPixelGrid, denoiseToGrid, decodeMardCode, gridToPngBlob } from "./colors.js";
import { detectColors } from "./colorId.js";
import { renderExport, gridToVox, downloadBlob } from "./exporter.js";
import * as D from "./doc.js";
import * as A from "./state.js";
import { storeRef, openFile, fileToDataUrl } from "./shared.js";
import * as api from "./api.js";

const close = () => storeRef.set(A.closeDialog);
const setOpt = fn => storeRef.set(fn);

function Head(title, extra) {
  return h("div", { class: "dlg-h" }, title, h("div", { class: "spacer" }), extra, h("button", { class: "icon-btn", onClick: close }, icon("x", 16)));
}
function Foot(...btns) { return h("div", { class: "dlg-f" }, btns); }
function Field(label, ...ctrl) { return h("div", { class: "field" }, h("span", null, label), ...ctrl); }
function Check(label, on, onChange) { return h("label", { class: "check" }, h("input", { type: "checkbox", checked: !!on, onChange: e => onChange(e.target.checked) }), label); }

// ---------- export ----------
export function ExportDialog(s) {
  const o = s.exportOpts, doc = s.history.present, grid = D.flatten(doc), used = A.countUsed(doc);
  const total = [...used.values()].reduce((a, b) => a + b, 0);
  const ids = [...used.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const tabs = [["chart", "图纸 PNG"], ["pixel", "像素图 PNG"], ["project", "工程 JSON"], ["vox", "MagicaVoxel"]];
  const set = (k, v) => setOpt(st => A.setExportOpt(st, k, v));
  const set2 = (k, v, flag) => setOpt(st => A.setExportOpt2(st, k, v, flag, true));
  const tabName = (tabs.find(t => t[0] === s.exportTab) || tabs[0])[1];
  const sideNote = s.exportTab === "pixel" ? "导出每格 1 像素的透明底 PNG，可用于再次导入或其他软件。" : s.exportTab === "project" ? "导出完整工程（含多图层与原图），可用「打开」继续编辑。" : "导出 MagicaVoxel .vox 文件（单层，Z=0）。";
  return h("div", { style: "display:contents" },
    h("div", { class: "dlg-h" }, h("div", { class: "dlg-title" }, icon("export", 16), "导出"), h("div", { class: "spacer" }), h("button", { class: "icon-btn", onClick: close }, icon("x", 16))),
    h("div", { class: "dlg-tabs" }, tabs.map(([k, t]) => h("button", { key: k, class: s.exportTab === k ? "on" : "", onClick: () => setOpt(st => A.setExportTab(st, k)) }, t))),
    h("div", { class: "dlg-b" },
      h("div", { class: "dlg-2col" },
        h("div", { class: "dlg-col" },
          s.exportTab === "chart"
            ? h("div", null,
              h("div", { class: "opt-card" },
                h("div", { class: "opt-h" }, icon("maximize", 13), "输出"),
                Field("分辨率", h("div", { class: "seg wide" }, ["2K", "4K", "8K"].map(r => h("button", { key: r, class: o.resolution === r ? "on" : "", onClick: () => set("resolution", r) }, r)))),
                Field("分区线", h("select", { value: String(o.gridFreq), onChange: e => set("gridFreq", +e.target.value) }, [0, 5, 10].map(n => h("option", { key: n, value: n }, n === 0 ? "不显示" : `每 ${n} 格`)))),
                Field("色卡排序", h("div", { class: "seg wide" }, h("button", { class: o.sortBy === "count" ? "on" : "", onClick: () => set("sortBy", "count") }, "按用量"), h("button", { class: o.sortBy === "id" ? "on" : "", onClick: () => set("sortBy", "id") }, "按色号")))),
              h("div", { class: "opt-card" },
                h("div", { class: "opt-h" }, icon("numbers", 13), "图纸标注"),
                h("div", { class: "chk-grid" },
                  Check("显示色号", o.showNumbers, v => set("showNumbers", v)),
                  Check("显示网格线", o.showGrid, v => set("showGrid", v)),
                  Check("显示坐标轴", o.showCoordinates, v => set("showCoordinates", v)),
                  Check("立体阴影", o.showShadow, v => set("showShadow", v)))),
              h("div", { class: "opt-card" },
                h("div", { class: "opt-h" }, icon("pencil", 13), "署名与水印"),
                Field("作者署名", h("input", { type: "text", placeholder: "留空则不显示", value: o.showAuthor ? o.author : "", onInput: e => set2("author", e.target.value, "showAuthor") })),
                Field("水印文字", h("input", { type: "text", placeholder: "留空则不显示", value: o.watermark ? o.wmText : "", onInput: e => set2("wmText", e.target.value, "watermark") })),
                Field("二维码内容", h("input", { type: "text", placeholder: "留空则不显示（如作品链接）", value: o.showQR ? o.qrText : "", onInput: e => set2("qrText", e.target.value, "showQR") }))))
            : h("div", { class: "opt-card" },
              h("div", { class: "opt-h" }, icon("info", 13), tabName),
              h("p", { class: "note", style: "margin:0 0 6px" }, sideNote))),
        h("aside", { class: "dlg-side" },
          h("div", { class: "opt-card" },
            h("div", { class: "opt-h" }, icon("beads", 13), "统计"),
            h("div", { class: "stat" }, h("span", null, "尺寸"), h("b", null, `${doc.width} × ${doc.height}`)),
            h("div", { class: "stat" }, h("span", null, "用色"), h("b", null, `${used.size} 种`)),
            h("div", { class: "stat" }, h("span", null, "总颗数"), h("b", null, `${total}`)),
            ids.length ? h("div", { class: "legend", style: "margin:6px 0 6px" }, ids.map(id => h("span", { key: id, class: "it" }, h("i", { style: `background:${COLOR_MAP.get(id).hex}` }), id, " ×", used.get(id)))) : null)))
    ),
    s.exportError ? h("div", { class: "dlg-err" }, icon("warning", 14), s.exportError) : null,
    Foot(
      h("button", { class: "tbtn", onClick: close }, "关闭"),
      h("button", { class: "tbtn primary", disabled: s.exportBusy || !total, onClick: () => doExport(s) }, s.exportBusy ? h("span", { class: "spin" }) : icon("export", 15), "导出"),
    ),
  );
}
async function doExport(s) {
  const doc = s.history.present, grid = D.flatten(doc), name = `mard-${doc.width}x${doc.height}`;
  try {
    setOpt(st => ({ ...st, exportBusy: true, exportError: null }));
    if (s.exportTab === "chart") { const r = await renderExport(grid, s.exportOpts); downloadBlob(r.blob, name + "-chart.png"); }
    else if (s.exportTab === "pixel") { downloadBlob(await gridToPngBlob(grid), name + ".png"); }
    else if (s.exportTab === "project") { downloadBlob(new Blob([JSON.stringify(D.documentToJson(doc))], { type: "application/json" }), name + ".json"); }
    else if (s.exportTab === "vox") { downloadBlob(gridToVox(grid), name + ".vox"); }
    setOpt(st => A.toast({ ...st, exportBusy: false }, "已导出", "ok"));
  } catch (e) { setOpt(st => ({ ...st, exportBusy: false, exportError: e.message })); }
}

// ---------- import ----------
export function ImportDialog(s) {
  const o = s.importOpts;
  return h("div", { style: "display:contents" },
    h("div", { class: "dlg-h" }, h("div", { class: "dlg-title" }, icon("image", 16), "导入图片"), h("div", { class: "spacer" }), h("button", { class: "icon-btn", onClick: close }, icon("x", 16))),
    h("div", { class: "dlg-b" },
      h("div", { class: "dlg-2col" },
        h("div", { class: "dlg-col" },
          o.src
            ? h("div", { class: "imp-prev" },
              h("img", { src: o.src }),
              h("div", { class: "imp-meta" }, h("b", null, o.srcName || "未命名图片"), h("span", null, "可裁剪局部或识别色号")),
              h("div", { class: "row" },
                h("button", { class: "tbtn", onClick: () => setOpt(st => A.openImgCrop(st)) }, icon("crop", 14), "裁剪 / 识别颜色"),
                h("button", { class: "tbtn", onClick: () => setOpt(st => A.setImportOpt(st, "src", null)) }, icon("trash", 14), "移除图片")))
            : h("div", { class: "drop imp-drop", onClick: () => pickImage(), onDragOver: e => { e.preventDefault(); e.currentTarget.classList.add("over"); }, onDragLeave: e => e.currentTarget.classList.remove("over"), onDrop: e => { e.preventDefault(); e.currentTarget.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) loadImage(f); } },
              icon("image", 30), h("div", { style: "margin-top:10px;font-weight:600;color:#374151" }, "点击选择或拖拽图片"), h("div", { class: "note", style: "margin-top:4px" }, "支持 PNG / JPG / WebP · 全程本地处理"))),
        h("aside", { class: "dlg-side" },
          h("div", { class: "opt-card" },
            h("div", { class: "opt-h" }, icon("grid", 13), "输出尺寸"),
            h("div", { class: "row" }, Field("宽", h("input", { type: "number", min: 1, max: 200, value: o.width, onInput: e => setOpt(st => A.setImportOpt(st, "width", clamp(+e.target.value || 1, 1, 200))) })), Field("高", h("input", { type: "number", min: 1, max: 200, value: o.height, onInput: e => setOpt(st => A.setImportOpt(st, "height", clamp(+e.target.value || 1, 1, 200))) })))),
          h("div", { class: "opt-card" },
            h("div", { class: "opt-h" }, icon("palette", 13), "配色"),
            Field("颜色数上限", h("input", { type: "number", min: 1, max: 291, value: o.maxColors, onInput: e => setOpt(st => A.setImportOpt(st, "maxColors", clamp(+e.target.value || 16, 1, 291))) })),
            Field("色号卡", h("select", { onChange: e => setOpt(st => A.setImportOpt(st, "paletteKey", e.target.value)) },
              (s.beanPalettes.length ? s.beanPalettes : [{ key: o.paletteKey || "mard221", title: "MARD 221 色" }]).map(p => h("option", { value: p.key, selected: (o.paletteKey || "mard221") === p.key }, p.title)))),
            s.colorFilter ? h("button", { class: "filter-chip", title: "清除限定色板", onClick: () => setOpt(A.clearColorFilter) }, `限定 ${s.colorFilter.size} 色`, icon("x", 12)) : null),
          h("div", { class: "imp-note note" }, icon("info", 13), h("span", null, "当前仅支持 AI 像素图：上传后由服务器生成像素图并自动匹配 MARD 色号，导入后可继续编辑。"))))
    ),
    s.importError ? h("div", { class: "dlg-err" }, icon("warning", 14), s.importError) : s.importStatus ? h("div", { class: "dlg-err info" }, icon("info", 14), s.importStatus) : null,
    Foot(
      h("span", { class: "foot-note" }, "AI 生成消耗 1 次"),
      h("button", { class: "tbtn", onClick: close }, "取消"),
      h("button", { class: "tbtn primary", disabled: !o.src || s.importBusy, onClick: () => runImport(s, true) }, s.importBusy ? h("span", { class: "spin" }) : icon("image", 15), s.importBusy ? "生成中…" : "导入"),
    ),
  );
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function pickImage() { openFile("image/*", f => loadImage(f)); }
async function loadImage(f) { const url = await fileToDataUrl(f); setOpt(st => A.setImportOpt(st, "src", url, "srcName", f.name)); }
async function runImport(s, apply) {
  const o = s.importOpts;
  setOpt(st => ({ ...st, importBusy: true, importError: null, importStatus: null }));
  try {
    let grid;
    if (o.mode === "ai") {
      const task = await generateAi(o);
      grid = task.grid;
      const aw = grid[0]?.length || 0, ah = grid.length;
      if (!aw || !ah) throw new Error("AI 生成结果为空");
      if (aw > 200 || ah > 200) throw new Error(`结果尺寸 ${aw}×${ah} 超过 200 格上限`);
      if (apply) {
        aiTask = task;
        const source = await shrinkImage(o.src);
        setOpt(st => A.setTaskUuid(A.importGrid(A.closeDialog(st), grid, aw, ah, source ? { src: source, name: o.srcName } : null), task.uuid));
        setOpt(st => A.toast(st, `已导入 AI 图纸 ${grid[0]?.length}×${grid.length}，可编辑后点「保存云端」`, "ok"));
        return;
      }
    } else {
      const allowed = allowedColorIds(s.colorLimit);
      if (o.mode === "detect") grid = await detectPixelGrid(o.src, o.threshold, allowed);
      else if (o.mode === "mard") { grid = await decodeMardCode(o.src); if (!grid) throw new Error("未识别到图纸码"); }
      else if (o.mode === "denoise") grid = await denoiseToGrid(o.src, o.width, o.height, o.threshold, allowed);
      else grid = await convertImage(o.src, o.width, o.height, o.mode, o.hardEdge, o.mode === "oneToOne" ? "oneToOne" : "fit", allowed);
      const h = grid.length, w = grid[0]?.length || 0;
      if (!w || !h) throw new Error("转换结果为空");
      if (w > 200 || h > 200) throw new Error(`结果尺寸 ${w}×${h} 超过 200 格上限，请缩小图片或降低目标尺寸`);
      if (apply) { setOpt(st => A.importGrid(A.closeDialog(st), grid, w, h)); setOpt(st => A.toast(st, `已导入 ${w}×${h}`, "ok")); return; }
    }
    setOpt(st => ({ ...st, importBusy: false, importStatus: null }));
  } catch (e) { setOpt(st => ({ ...st, importBusy: false, importStatus: null, importError: e.message })); }
}

// ---------- AI 像素图（服务器） ----------
let aiTask = null; // {uuid, grid(本地色号), byLocal(本地色号→色码), markedImage}
let aiPreview = null; // {sig, task} 缓存预览结果，避免「转换预览」后再点「导入」重复扣次数
const aiSig = o => [o.src, o.width, o.height, o.maxColors, o.paletteKey].join("|");
const wait = ms => new Promise(r => setTimeout(r, ms));
const setStatus = t => setOpt(st => ({ ...st, importStatus: t }));

async function generateAi(o) {
  const sig = aiSig(o);
  if (aiPreview && aiPreview.sig === sig) return aiPreview.task;
  if (!api.hasToken()) {
    setStatus("登录中（模拟登录）...");
    const u = await api.ensureLogin();
    if (!u) throw new Error("登录失败：模拟登录接口不可用，请确认服务端已开启");
    storeRef.set(st => A.setApiUser(st, u));
  }
  setStatus("上传图片中...");
  const url = await api.uploadImage(o.src, o.srcName || "image.png");
  setStatus("提交生成任务中（消耗 1 次生成次数）...");
  const sub = await api.submitPixelImage({ image_url: url, width: o.width, height: o.height, max_colors: o.maxColors, palette_key: o.paletteKey || undefined });
  const uuid = sub.uuid;
  let d = null;
  for (;;) {
    setStatus("AI 生成中...（每 3 秒查询一次，一般 30 秒左右出图）");
    await wait(3000);
    d = await api.getPixelImageStatus(uuid);
    if (storeRef.get()?.dialog?.type !== "import") throw new Error("已取消");
    if (d.status === "done") break;
    if (d.status === "failed") throw new Error(d.error_message || "生成失败，次数已退还");
  }
  setStatus("获取图纸中...");
  const pat = await api.getPixelImagePattern(uuid);
  const { grid, byLocal } = api.matrixToLocal(pat.matrix, pat.colors || []);
  api.refreshMe().then(u => { if (u) storeRef.set(st => A.setApiUser(st, u)); }).catch(() => {});
  const task = { uuid, grid, byLocal, markedImage: pat.marked_image || d.marked_image };
  aiPreview = { sig, task };
  return task;
}

/** 把当前编辑结果写回服务器并重出图纸 */
export async function saveCloud() {
  const s = storeRef.get();
  if (!aiTask || !s.taskUuid) { storeRef.set(st => A.toast(st, "没有可保存的 AI 任务", "err")); return; }
  if (s.importBusy) return;
  setOpt(st => ({ ...st, importBusy: true }));
  try {
    const doc = s.history.present;
    const grid = D.flatten(doc);
    const orig = aiTask.grid;
    const cells = [];
    for (let y = 0; y < doc.height; y++) for (let x = 0; x < doc.width; x++) {
      const cur = grid[y]?.[x] ?? null, old = orig[y]?.[x] ?? null;
      if (cur !== old) {
        const code = cur ? (aiTask.byLocal.get(cur) || await api.localToCode(cur)) : "";
        cells.push([y, x, code]);
      }
    }
    if (!cells.length) { storeRef.set(st => A.toast({ ...st, importBusy: false }, "图纸与生成时一致，无需保存", "info")); return; }
    for (let i = 0; i < cells.length; i += 20000) await api.savePatternEdit(s.taskUuid, cells.slice(i, i + 20000));
    const r = await api.renderPattern(s.taskUuid);
    storeRef.set(st => A.toast({ ...st, importBusy: false }, `已保存（${cells.length} 处改动），图纸已重出${r.poster_updated ? "，海报已更新" : ""}`, "ok"));
  } catch (e) {
    storeRef.set(st => A.toast({ ...st, importBusy: false }, "保存失败：" + e.message, "err"));
  }
}

// ---------- crop ----------
export function CropDialog(s) {
  const doc = s.history.present, r = s.cropRect || { x0: 0, y0: 0, x1: doc.width - 1, y1: doc.height - 1 };
  const b = { x: Math.min(r.x0, r.x1), y: Math.min(r.y0, r.y1), w: Math.abs(r.x0 - r.x1) + 1, h: Math.abs(r.y0 - r.y1) + 1 };
  const upd = (k, v) => setOpt(st => A.setCropRect(st, { ...r, [k]: v }));
  return h("div", { style: "display:contents" },
    Head("裁剪图纸"),
    h("div", { class: "dlg-b" },
      h("div", { class: "note", style: "margin-bottom:10px" }, "在画布上按住鼠标拖出裁剪区域，或直接输入数值。裁剪会作用于所有图层。"),
      h("div", { class: "grid2" },
        Field("左上角 X", h("input", { type: "number", min: 0, max: doc.width - 1, value: b.x, onInput: e => { const v = clamp(+e.target.value || 0, 0, doc.width - 1); setOpt(st => A.setCropRect(st, { x0: v, y0: b.y, x1: v + b.w - 1, y1: b.y + b.h - 1 })); } })),
        Field("左上角 Y", h("input", { type: "number", min: 0, max: doc.height - 1, value: b.y, onInput: e => { const v = clamp(+e.target.value || 0, 0, doc.height - 1); setOpt(st => A.setCropRect(st, { x0: b.x, y0: v, x1: b.x + b.w - 1, y1: v + b.h - 1 })); } })),
        Field("宽度", h("input", { type: "number", min: 1, max: doc.width, value: b.w, onInput: e => { const v = clamp(+e.target.value || 1, 1, doc.width - b.x); setOpt(st => A.setCropRect(st, { x0: b.x, y0: b.y, x1: b.x + v - 1, y1: b.y + b.h - 1 })); } })),
        Field("高度", h("input", { type: "number", min: 1, max: doc.height, value: b.h, onInput: e => { const v = clamp(+e.target.value || 1, 1, doc.height - b.y); setOpt(st => A.setCropRect(st, { x0: b.x, y0: b.y, x1: b.x + b.w - 1, y1: b.y + v - 1 })); } })),
      ),
      h("div", { class: "note" }, `当前选区：${b.w} × ${b.h}，共 ${b.w * b.h} 格`),
    ),
    Foot(h("button", { class: "tbtn", onClick: close }, "取消"), h("button", { class: "tbtn primary", onClick: () => setOpt(st => A.applyCrop(A.closeDialog(st), b)) }, "裁剪")),
  );
}

// ---------- 原图裁剪 / 色号识别 ----------
/** 随工程保存的原图：最长边 1280、JPEG 0.82（localStorage 与 JSON 体积友好） */
function shrinkImage(src, max = 1280, quality = 0.82) {
  return new Promise(res => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
      const cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(im, 0, 0, cv.width, cv.height);
      try { res(cv.toDataURL("image/jpeg", quality)); } catch { res(null); }
    };
    im.onerror = () => res(null);
    im.src = src;
  });
}

const CROP_W = 620, CROP_H = 380;
const cropImgs = new Map(); // src -> { el, ok }
let cropDrag = null;
function cropImage(src) {
  if (!src) return null;
  let e = cropImgs.get(src);
  if (!e) {
    e = { el: null, ok: false };
    const im = new Image();
    im.onload = () => { e.ok = true; e.el = im; storeRef.set(st => ({ ...st })); };
    im.onerror = () => { e.ok = "err"; storeRef.set(st => ({ ...st })); };
    im.src = src;
    cropImgs.set(src, e);
    if (cropImgs.size > 3) { const k = cropImgs.keys().next().value; if (k !== src) cropImgs.delete(k); }
  }
  return e.ok === true ? e.el : null;
}
function cropGeom(img) {
  const k = Math.min(CROP_W / img.naturalWidth, CROP_H / img.naturalHeight);
  const w = img.naturalWidth * k, h = img.naturalHeight * k;
  return { k, w, h, ox: (CROP_W - w) / 2, oy: (CROP_H - h) / 2 };
}
function drawCrop(canvas, img, rect) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(CROP_W * dpr); canvas.height = Math.round(CROP_H * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const g = cropGeom(img);
  ctx.fillStyle = "#111827"; ctx.fillRect(0, 0, CROP_W, CROP_H);
  ctx.drawImage(img, g.ox, g.oy, g.w, g.h);
  const x = g.ox + rect.x * g.k, y = g.oy + rect.y * g.k, w = rect.w * g.k, h = rect.h * g.k;
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.fillRect(g.ox, g.oy, g.w, y - g.oy);
  ctx.fillRect(g.ox, y + h, g.w, g.oy + g.h - y - h);
  ctx.fillRect(g.ox, y, x - g.ox, h);
  ctx.fillRect(x + w, y, g.ox + g.w - x - w, h);
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.strokeRect(x + .5, y + .5, w, h);
  ctx.fillStyle = "#fff"; ctx.strokeStyle = "#D4363C"; ctx.lineWidth = 1.5;
  for (const [hx, hy] of [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]) { ctx.beginPath(); ctx.rect(hx - 5, hy - 5, 10, 10); ctx.fill(); ctx.stroke(); }
}
function cropPos(e, canvas, img) {
  const r = canvas.getBoundingClientRect(), g = cropGeom(img);
  const cx = (e.clientX - r.left) * (CROP_W / r.width), cy = (e.clientY - r.top) * (CROP_H / r.height);
  return { ix: (cx - g.ox) / g.k, iy: (cy - g.oy) / g.k, tol: 10 / g.k, iw: img.naturalWidth, ih: img.naturalHeight };
}
function cropDown(e, img) {
  if (!img) return;
  e.preventDefault();
  const st = storeRef.get(), userRect = st.imgCrop?.rect || null, rect = userRect || { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
  const { ix, iy, tol, iw, ih } = cropPos(e, e.currentTarget, img);
  const near = (a, b) => Math.abs(a - b) <= tol;
  for (const [k, cx, cy] of [["nw", rect.x, rect.y], ["ne", rect.x + rect.w, rect.y], ["se", rect.x + rect.w, rect.y + rect.h], ["sw", rect.x, rect.y + rect.h]]) {
    if (near(ix, cx) && near(iy, cy)) { cropDrag = { mode: k, iw, ih }; return; }
  }
  if (userRect && ix > rect.x + tol && ix < rect.x + rect.w - tol && iy > rect.y + tol && iy < rect.y + rect.h - tol) { cropDrag = { mode: "move", ox: ix - rect.x, oy: iy - rect.y, iw, ih }; return; }
  const ax = clamp(ix, 0, iw), ay = clamp(iy, 0, ih);
  cropDrag = { mode: "new", ax, ay, iw, ih };
  storeRef.set(s2 => A.setImgCrop(s2, { rect: { x: Math.round(ax), y: Math.round(ay), w: 1, h: 1 } }));
}
function cropMove(e, img) {
  if (!cropDrag || !img) return;
  const st = storeRef.get(), rect = st.imgCrop?.rect || { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
  const { ix, iy, iw, ih } = cropPos(e, e.currentTarget, img);
  const x = clamp(ix, 0, iw), y = clamp(iy, 0, ih), d = cropDrag;
  let r;
  if (d.mode === "nw") r = { x, y, w: rect.x + rect.w - x, h: rect.y + rect.h - y };
  else if (d.mode === "ne") r = { x: rect.x, y, w: x - rect.x, h: rect.y + rect.h - y };
  else if (d.mode === "se") r = { x: rect.x, y: rect.y, w: x - rect.x, h: y - rect.y };
  else if (d.mode === "sw") r = { x, y: rect.y, w: rect.x + rect.w - x, h: y - rect.y };
  else if (d.mode === "move") r = { x: clamp(x - d.ox, 0, iw - rect.w), y: clamp(y - d.oy, 0, ih - rect.h), w: rect.w, h: rect.h };
  else r = { x: Math.min(d.ax, x), y: Math.min(d.ay, y), w: Math.abs(x - d.ax), h: Math.abs(y - d.ay) };
  r = { x: Math.round(r.x), y: Math.round(r.y), w: Math.max(1, Math.round(r.w)), h: Math.max(1, Math.round(r.h)) };
  storeRef.set(s2 => A.setImgCrop(s2, { rect: r }));
}

/** 导入用的原图裁剪 + 色号识别对话框 */
export function ImageCropDialog(s) {
  const src = s.importOpts.src, c = s.imgCrop || { rect: null, result: null, busy: false };
  const img = cropImage(src);
  const rect = c.rect || (img ? { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight } : null);
  const res = c.result || [];
  const setC = patch => setOpt(st => A.setImgCrop(st, patch));
  const allowed = allowedColorIds(s.colorLimit);
  const backToImport = st => A.openDialog(A.closeDialog(st), { type: "import" });

  const detectNow = async () => {
    if (!img) return;
    setC({ busy: true, result: null });
    try {
      const out = await detectColors(src, rect, allowedColorIds(storeRef.get().colorLimit));
      if (!out) {
        setC({ busy: false });
        setOpt(st => A.toast(st, "未识别到有效色号，请尝试调整框选范围，确保包含清晰的色块", "warn"));
        return;
      }
      setC({ busy: false, result: out });
      setOpt(st => A.toast(st, `识别到 ${out.length} 种色号`, "ok"));
    } catch (e) { setC({ busy: false }); setOpt(st => A.toast(st, "识别失败：" + e.message, "err")); }
  };
  const cropApply = () => {
    if (!img || !rect) return;
    const cv = document.createElement("canvas");
    cv.width = Math.round(rect.w); cv.height = Math.round(rect.h);
    cv.getContext("2d").drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, cv.width, cv.height);
    const url = cv.toDataURL("image/png");
    setOpt(st => backToImport(A.setImportOpt(st, "src", url)));
  };
  const useFilter = () => {
    const ids = res.map(r => r.id);
    setOpt(st => A.toast(A.openDialog(A.setColorFilter(A.closeDialog(st), ids), { type: "import" }), `已限定 ${ids.length} 种色号，AI 结果只保留这些颜色`, "ok"));
  };
  const paletteIds = [...allowed].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  return h("div", { style: "display:contents" },
    Head("裁剪原图 / 识别颜色"),
    h("div", { class: "dlg-b" },
      img ? h("canvas", {
        class: "crop-canvas",
        ref: el => { if (rect) drawCrop(el, img, rect); },
        onPointerDown: e => cropDown(e, img),
        onPointerMove: e => cropMove(e, img),
        onPointerUp: () => { cropDrag = null; },
        onPointerLeave: () => { cropDrag = null; },
      }) : h("div", { class: "note" }, "图片加载中…"),
      h("div", { class: "note", style: "margin-top:8px" }, rect ? `选区：${Math.round(rect.w)} × ${Math.round(rect.h)}（拖四角调整，框内拖动平移）` : "", "　识别出的色号会写入“限定色板”，AI 结果只保留这些颜色。"),
      c.busy ? h("div", { class: "note", style: "margin-top:8px" }, h("span", { class: "spin" }), " 识别中…") : null,
      res.length ? h("div", { class: "card", style: "margin-top:10px" },
        h("h4", null, `识别结果 · ${res.length} 色`),
        h("div", { class: "cid-chips" }, res.map(r => {
          const col = COLOR_MAP.get(r.id) || { hex: "#e5e7eb", name: r.id };
          return h("button", { key: r.id, class: "cid-chip", title: "点击移除", onClick: () => setC({ result: res.filter(x => x.id !== r.id) }) },
            h("i", { style: `background:${col.hex}` }), h("b", null, r.id), h("span", null, col.name), r.pct ? h("em", null, r.pct + "%") : null, icon("x", 11));
        })),
        h("div", { class: "row", style: "margin-top:8px" },
          h("select", { style: "flex:1", onChange: e => { const id = e.target.value; e.target.value = ""; if (!id || res.some(r => r.id === id)) return; setC({ result: [...res, { id, px: 0, pct: 0 }] }); } },
            h("option", { value: "" }, "+ 补充色号"), paletteIds.map(id => h("option", { key: id, value: id }, `${id} ${COLOR_MAP.get(id).name}`)))),
        h("div", { class: "row", style: "margin-top:8px" }, h("button", { class: "tbtn primary", disabled: !res.length, onClick: useFilter }, icon("check", 14), `应用为限定色板（${res.length} 色）`)),
      ) : null,
    ),
    Foot(
      h("button", { class: "tbtn", onClick: close }, "取消"),
      h("button", { class: "tbtn", onClick: () => setC({ rect: null, result: null }) }, "重置选区"),
      h("button", { class: "tbtn", disabled: !img || c.busy, onClick: detectNow }, icon("magic", 14), "识别颜色"),
      h("button", { class: "tbtn", onClick: () => setOpt(backToImport) }, "使用原图"),
      h("button", { class: "tbtn primary", disabled: !img, onClick: cropApply }, icon("crop", 14), "应用裁剪"),
    ),
  );
}

// ---------- resize ----------
export function ResizeDialog(s) {
  const doc = s.history.present, d = s.dialog;
  const ratio = doc.width / doc.height;
  const rw = d.w ?? doc.width, rh = d.h ?? doc.height;
  const setW = v => setOpt(st => ({ ...st, dialog: { ...st.dialog, w: v, h: clamp(Math.round(v / ratio), 1, 200) } }));
  const setH = v => setOpt(st => ({ ...st, dialog: { ...st.dialog, w: clamp(Math.round(v * ratio), 1, 200), h: v } }));
  return h("div", { style: "display:contents" },
    Head("调整图纸尺寸"),
    h("div", { class: "dlg-b" },
      h("div", { class: "grid2" },
        Field("宽度（格）", h("input", { type: "number", min: 1, max: 200, value: rw, onInput: e => setW(clamp(+e.target.value || 1, 1, 200)) })),
        Field("高度（格）", h("input", { type: "number", min: 1, max: 200, value: rh, onInput: e => setH(clamp(+e.target.value || 1, 1, 200)) })),
      ),
      h("div", { class: "note" }, "已有内容居中保留，新增区域为空。此操作会重置撤销历史。"),
    ),
    Foot(h("button", { class: "tbtn", onClick: () => close() }, "取消"),
        h("button", { class: "tbtn primary", onClick: () => { const W = d.w ?? doc.width, H = d.h ?? doc.height; setOpt(st => A.resizeDoc(A.closeDialog(st), W, H)); } }, "完成")),
  );
}

// ---------- new ----------
export function NewDialog(s) {
  return h("div", { style: "display:contents" },
    Head("新建图纸"),
    h("div", { class: "dlg-b" },
      Field("模板尺寸", h("div", { class: "grid3" }, A.SIZES.map(n => h("button", { key: n, class: "tbtn", style: "border:1px solid var(--line)", onClick: () => { setOpt(st => A.newDoc(A.closeDialog(st), n)); setOpt(st => A.toast(st, `已新建 ${n}×${n}`, "ok")); } }, `${n} × ${n}`)))),
      h("div", { class: "note" }, "当前图纸会被替换（已自动保存到浏览器，可用「打开」导入之前导出的工程）。"),
    ),
    Foot(h("button", { class: "tbtn", onClick: close }, "取消")),
  );
}

// ---------- shortcuts ----------
export function ShortcutsDialog(s) {
  const rows = [["V / M / B / I / H / E / D", "拖动 / 选区 / 画笔 / 取色 / 替换 / 擦除 / 删色"], ["空格（按住）/ Alt（按住）", "临时拖动 / 临时取色"], ["G / R / A", "网格（全部→5格→无）/ 标尺 / 色号"], ["F / Shift+F", "专注模式 / 适应窗口"], ["O", "查看原图 / 回到图纸"], ["选区：点击 / 拖动 / 长按或右键", "智能轮廓 / 矩形框选 / 同色连选"], ["选区浮条 + − 后点击 / 双击", "加减一颗 / 加减周围同色"], ["Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y", "撤销 / 重做"], ["Ctrl+S", "保存工程"], ["Ctrl+A / Ctrl+Shift+I", "全选 / 反选"], ["Ctrl+C / Ctrl+X / Ctrl+V", "复制 / 剪切 / 粘贴"], ["Delete / Backspace", "删除选区内容"], ["箭头键", "移动选区 1 格"], ["Ctrl+D", "取消选择"], ["鼠标滚轮 / 空格拖动", "缩放 / 平移"], ["右键", "上下文菜单"], ["Shift+点击 / Alt+点击（选区）", "加选 / 减选"], ["画笔长按 / 双击同一格", "相似色九宫格 / 填充该区域"], ["直线 / 矩形 / 圆形拖动后", "浮条确认（Enter）/ 取消（Esc）"], ["Esc", "关闭弹层 → 取消选区 → 回到拖动"]];
  return h("div", { style: "display:contents" },
    Head("快捷键"),
    h("div", { class: "dlg-b" }, rows.map(([k, v]) => h("div", { class: "stat" }, h("span", { class: "kbd" }, k), h("span", null, v)))),
    Foot(h("button", { class: "tbtn primary", onClick: close }, "关闭")),
  );
}


