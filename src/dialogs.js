// Dialogs: export, import, crop, resize, new, shortcuts
import { h } from "./ui.js";
import { icon } from "./icons.js";
import { COLORS, COLOR_MAP, allowedColorIds, convertImage, detectPixelGrid, denoiseToGrid, decodeMardCode, gridToPngBlob, gridThumbnail } from "./colors.js";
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
  return h("div", { style: "display:contents" },
    Head("导出", h("div", { class: "tabs", style: "margin:0;border:0" }, tabs.map(([k, t]) => h("button", { key: k, class: s.exportTab === k ? "on" : "", onClick: () => setOpt(st => A.setExportTab(st, k)) }, t)))),
    h("div", { class: "dlg-b" },
      h("div", { class: "grid2" },
        h("div", null,
          s.exportTab === "chart" ? h("div", null,
            Field("分辨率", h("div", { class: "seg" }, ["2K", "4K", "8K"].map(r => h("button", { key: r, class: o.resolution === r ? "on" : "", onClick: () => setOpt(st => A.setExportOpt(st, "resolution", r)) }, r)))),
            Check("显示色号", o.showNumbers, v => setOpt(st => A.setExportOpt(st, "showNumbers", v))),
            Check("显示网格线", o.showGrid, v => setOpt(st => A.setExportOpt(st, "showGrid", v))),
            Check("显示坐标轴", o.showCoordinates, v => setOpt(st => A.setExportOpt(st, "showCoordinates", v))),
            Check("立体阴影", o.showShadow, v => setOpt(st => A.setExportOpt(st, "showShadow", v))),
            Field("分区线", h("select", { value: String(o.gridFreq), onChange: e => setOpt(st => A.setExportOpt(st, "gridFreq", +e.target.value)) }, [0, 5, 10].map(n => h("option", { key: n, value: n }, n === 0 ? "不显示" : `每 ${n} 格`)))),
            Field("色卡排序", h("div", { class: "seg" }, h("button", { class: o.sortBy === "count" ? "on" : "", onClick: () => setOpt(st => A.setExportOpt(st, "sortBy", "count")) }, "按用量"), h("button", { class: o.sortBy === "id" ? "on" : "", onClick: () => setOpt(st => A.setExportOpt(st, "sortBy", "id")) }, "按色号"))),
            Field("作者署名", h("input", { type: "text", placeholder: "留空则不显示", value: o.showAuthor ? o.author : "", onInput: e => setOpt(st => A.setExportOpt2(st, "author", e.target.value, "showAuthor", true)) })),
            Field("水印文字", h("input", { type: "text", placeholder: "留空则不显示", value: o.watermark ? o.wmText : "", onInput: e => setOpt(st => A.setExportOpt2(st, "wmText", e.target.value, "watermark", true)) })),
            Field("二维码内容", h("input", { type: "text", placeholder: "留空则不显示（如作品链接）", value: o.showQR ? o.qrText : "", onInput: e => setOpt(st => A.setExportOpt2(st, "qrText", e.target.value, "showQR", true)) })),
          ) : null,
          s.exportTab === "pixel" ? h("div", { class: "note" }, "导出每格 1 像素的透明底 PNG，可用于再次导入或其他软件。") : null,
          s.exportTab === "project" ? h("div", { class: "note" }, "导出完整工程（含多图层），可用「打开」继续编辑。") : null,
          s.exportTab === "vox" ? h("div", { class: "note" }, "导出 MagicaVoxel .vox 文件（单层，Z=0）。") : null,
          h("div", { class: "card" },
            h("h4", null, "统计"),
            h("div", { class: "stat" }, h("span", null, "尺寸"), h("b", null, `${doc.width} × ${doc.height}`)),
            h("div", { class: "stat" }, h("span", null, "用色"), h("b", null, `${used.size} 种`)),
            h("div", { class: "stat" }, h("span", null, "总颗数"), h("b", null, `${total}`)),
            ids.length ? h("div", { class: "legend", style: "margin-top:8px" }, ids.map(id => h("span", { key: id, class: "it" }, h("i", { style: `background:${COLOR_MAP.get(id).hex}` }), id, " ×", used.get(id)))) : null,
          ),
        ),
        h("div", null, s.exportResult ? h("div", { class: "prev" }, h("img", { src: s.exportResult, style: "max-width:100%;max-height:420px" })) : h("div", { class: "prev" }, h("div", { class: "empty" }, "点击「生成预览」查看效果"))),
      ),
      s.exportError ? h("div", { class: "note", style: "color:var(--danger)" }, s.exportError) : null,
    ),
    Foot(
      s.exportTab === "chart" ? h("button", { class: "tbtn", disabled: s.exportBusy, onClick: () => renderPreview(s) }, s.exportBusy ? h("span", { class: "spin" }) : icon("focus", 15), "生成预览") : null,
      h("button", { class: "tbtn", onClick: close }, "关闭"),
      h("button", { class: "tbtn primary", disabled: s.exportBusy || !total, onClick: () => doExport(s) }, s.exportBusy ? h("span", { class: "spin" }) : icon("download", 15), "导出"),
    ),
  );
}
async function renderPreview(s) { setOpt(st => ({ ...st, exportBusy: true, exportError: null })); try { const r = await renderExport(D.flatten(s.history.present), s.exportOpts); setOpt(st => ({ ...st, exportBusy: false, exportResult: r.dataUrl })); } catch (e) { setOpt(st => ({ ...st, exportBusy: false, exportError: e.message })); } }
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
const MODES = [["ai", "AI 像素图"], ["restoration", "还原"], ["cartoon", "卡通"], ["vivid", "鲜艳"], ["portrait", "人像"], ["photo", "照片"], ["oneToOne", "像素画 1:1"], ["detect", "像素画自动识别"], ["mard", "MARD 图纸码"], ["denoise", "去底色/降噪"]];
export function ImportDialog(s) {
  const o = s.importOpts;
  const isAuto = ["detect", "mard"].includes(o.mode);
  return h("div", { style: "display:contents" },
    Head("导入图片"),
    h("div", { class: "dlg-b" },
      h("div", { class: "grid2" },
        h("div", null,
          o.src ? h("div", { class: "card", style: "padding:8px" }, h("img", { src: o.src, style: "max-width:100%;max-height:220px;display:block;margin:auto;border-radius:6px;image-rendering:pixelated" }), h("div", { class: "note", style: "margin-top:6px;text-align:center" }, o.srcName, " · ", h("a", { href: "#", onClick: e => { e.preventDefault(); setOpt(st => A.setImportOpt(st, "src", null)); } }, "移除"))) :
            h("div", { class: "drop", onClick: () => pickImage(), onDragOver: e => { e.preventDefault(); e.currentTarget.classList.add("over"); }, onDragLeave: e => e.currentTarget.classList.remove("over"), onDrop: e => { e.preventDefault(); e.currentTarget.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) loadImage(f); } }, icon("image", 28), h("div", { style: "margin-top:8px" }, "点击选择或拖拽图片到此处"), h("div", { class: "note", style: "margin-top:4px" }, "支持 PNG / JPG / WebP，全程本地处理")),
          h("div", { style: "height:12px" }),
          Field("转换模式", h("div", { class: "seg", style: "flex-wrap:wrap" }, MODES.map(([k, t]) => h("button", { key: k, class: o.mode === k ? "on" : "", onClick: () => setOpt(st => A.setImportOpt(st, "mode", k)) }, t)))),
          isAuto ? null : h("div", { class: "row" }, Field("宽", h("input", { type: "number", min: 1, max: 200, value: o.width, onInput: e => setOpt(st => A.setImportOpt(st, "width", clamp(+e.target.value || 1, 1, 200))) })), Field("高", h("input", { type: "number", min: 1, max: 200, value: o.height, onInput: e => setOpt(st => A.setImportOpt(st, "height", clamp(+e.target.value || 1, 1, 200))) }))),
          o.mode === "ai" ? h("div", { class: "row" },
            Field("颜色数上限", h("input", { type: "number", min: 1, max: 291, value: o.maxColors, onInput: e => setOpt(st => A.setImportOpt(st, "maxColors", clamp(+e.target.value || 16, 1, 291))) })),
            Field("色号卡", h("select", { onChange: e => setOpt(st => A.setImportOpt(st, "paletteKey", e.target.value)) },
              (s.beanPalettes.length ? s.beanPalettes : [{ key: o.paletteKey || "mard221", title: "MARD 221 色" }]).map(p => h("option", { value: p.key, selected: (o.paletteKey || "mard221") === p.key }, p.title)))),
          ) : null,
          o.mode === "photo" ? Check("硬边（关闭抗锯齿）", o.hardEdge, v => setOpt(st => A.setImportOpt(st, "hardEdge", v))) : null,
          o.mode === "denoise" || o.mode === "detect" ? Field("背景色容差 " + o.threshold, h("input", { type: "range", min: 10, max: 120, value: o.threshold, onInput: e => setOpt(st => A.setImportOpt(st, "threshold", +e.target.value)) })) : null,
          h("div", { class: "note" }, modeHint(o.mode)),
        ),
        h("div", null,
          s.importPreview ? h("div", { class: "prev" }, h("img", { src: s.importPreview, style: "max-width:100%;max-height:320px;image-rendering:pixelated" })) : h("div", { class: "prev" }, h("div", { class: "empty" }, s.importBusy ? h("span", { class: "spin" }) : "点击「转换预览」查看效果")),
          s.importError ? h("div", { class: "note", style: "color:var(--danger);margin-top:8px" }, s.importError) : null,
          !s.importError && s.importStatus ? h("div", { class: "note", style: "margin-top:8px" }, s.importStatus) : null,
        ),
      ),
    ),
    Foot(
      h("button", { class: "tbtn", disabled: !o.src || s.importBusy, onClick: () => runImport(s, false) }, s.importBusy ? h("span", { class: "spin" }) : icon("focus", 15), "转换预览"),
      h("button", { class: "tbtn", onClick: close }, "取消"),
      h("button", { class: "tbtn primary", disabled: !o.src || s.importBusy, onClick: () => runImport(s, true) }, "导入"),
    ),
  );
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function modeHint(m) {
  return { restoration: "自动根据图片色彩复杂度选择 24/64/240 色聚类，适合大多数图片。", ai: "上传到服务器用 AI 生成像素图并自动匹配 MARD 色号（消耗 1 次生成次数）；导入后可编辑，顶栏「保存云端」会重出图纸。", cartoon: "24 色聚类，加深暗部权重，适合线稿、卡通图。", vivid: "64 色聚类并提升饱和度，适合色彩鲜明的插画。", portrait: "240 色聚类，细节保留最多，适合照片级人像。", photo: "直接缩放后逐格匹配最接近的 MARD 色，不聚类。", oneToOne: "按原图像素 1:1 映射，透明像素视为空格。", detect: "自动识别像素画的格子大小并对齐，去掉连通背景色。", mard: "识别 MARD 拼豆助手生成的图纸码（顶部条纹），还原为图纸。", denoise: "双边滤波去噪后按格多数投票，并去掉四角连通的背景色。" }[m];
}
function pickImage() { openFile("image/*", f => loadImage(f)); }
async function loadImage(f) { const url = await fileToDataUrl(f); setOpt(st => A.setImportOpt(st, "src", url, "srcName", f.name)); }
async function runImport(s, apply) {
  const o = s.importOpts;
  setOpt(st => ({ ...st, importBusy: true, importError: null, importStatus: null }));
  try {
    let grid, prev;
    if (o.mode === "ai") {
      const task = await generateAi(o);
      grid = task.grid;
      prev = task.markedImage || gridThumbnail(grid, 8);
      if (apply) {
        aiTask = task;
        setOpt(st => A.setTaskUuid(A.importGrid(A.closeDialog(st), grid, grid[0]?.length || 0, grid.length), task.uuid));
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
      prev = gridThumbnail(grid, 8);
    }
    setOpt(st => ({ ...st, importBusy: false, importStatus: null, importPreview: prev }));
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

// ---------- resize ----------
let rz = { w: 0, h: 0 };
export function ResizeDialog(s) {
  const doc = s.history.present;
  if (!rz.w) rz = { w: doc.width, h: doc.height };
  const ratio = doc.width / doc.height;
  const setW = v => { rz = { w: v, h: clamp(Math.round(v / ratio), 1, 200) }; setOpt(st => st); };
  const setH = v => { rz = { w: clamp(Math.round(v * ratio), 1, 200), h: v }; setOpt(st => st); };
  return h("div", { style: "display:contents" },
    Head("调整图纸尺寸"),
    h("div", { class: "dlg-b" },
      h("div", { class: "grid2" },
        Field("宽度（格）", h("input", { type: "number", min: 1, max: 200, value: rz.w, onInput: e => setW(clamp(+e.target.value || 1, 1, 200)) })),
        Field("高度（格）", h("input", { type: "number", min: 1, max: 200, value: rz.h, onInput: e => setH(clamp(+e.target.value || 1, 1, 200)) })),
      ),
      h("div", { class: "note" }, "已有内容居中保留，新增区域为空。此操作会重置撤销历史。"),
    ),
    Foot(h("button", { class: "tbtn", onClick: () => { rz = { w: 0, h: 0 }; close(); } }, "取消"),
        h("button", { class: "tbtn primary", onClick: () => { const { w, h: hh } = rz; rz = { w: 0, h: 0 }; setOpt(st => A.resizeDoc(st, w, hh)); } }, "完成")),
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
  const rows = [["H / S / I / G / B / E / R / D", "切换工具"], ["Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y", "撤销 / 重做"], ["Ctrl+S", "保存工程"], ["Ctrl+A / Ctrl+Shift+I", "全选 / 反选"], ["Ctrl+C / Ctrl+X / Ctrl+V", "复制 / 剪切 / 粘贴"], ["Delete / Backspace", "删除选区内容"], ["箭头键", "移动选区 1 格"], ["Ctrl+D", "取消选择"], ["鼠标滚轮 / Ctrl+滚轮 / 双击", "平移 / 缩放 / 适应窗口"], ["右键", "上下文菜单"], ["Shift+点击（选择工具）", "扩大选区 1 格"]];
  return h("div", { style: "display:contents" },
    Head("快捷键"),
    h("div", { class: "dlg-b" }, rows.map(([k, v]) => h("div", { class: "stat" }, h("span", { class: "kbd" }, k), h("span", null, v)))),
    Foot(h("button", { class: "tbtn primary", onClick: close }, "关闭")),
  );
}


