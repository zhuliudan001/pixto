// Root view
import { h } from "./ui.js";
import { icon } from "./icons.js";
import { COLORS, COLOR_MAP, allowedColorIds, similarColors } from "./colors.js";
import * as D from "./doc.js";
import * as A from "./state.js";
import { setupCanvas } from "./canvas.js";
import { storeRef, openFile, fileToDataUrl, downloadText } from "./shared.js";
import { ExportDialog, ImportDialog, ImageCropDialog, CropDialog, ResizeDialog, NewDialog, ShortcutsDialog, saveCloud } from "./dialogs.js";

const CLIP = 180; // rough half width of a floating bar, for edge clamping
function openProject() {
  openFile(".json,application/json,image/png", async f => {
    if (/image\/png/.test(f.type)) { const url = await fileToDataUrl(f); storeRef.set(st => A.openImportWith(st, url, f.name)); return; }
    try { const doc = D.documentFromJson(JSON.parse(await f.text())); storeRef.set(st => A.importDoc(st, doc)); }
    catch (e) { storeRef.set(st => A.toast(st, "打开失败：" + e.message, "err")); }
  });
}

export function App(s) {
  const doc = s.history.present, used = A.countUsed(doc), wide = window.matchMedia("(min-width:901px)").matches, asm = s.mode === "assembly";
  return h("div", { id: "app", class: s.focus ? "focus" : "" },
    TopBar(s, wide),
    h("div", { class: "main" + (s.showRulers ? " rulers-on" : "") },
      wide ? null : LayersPanel(s, doc),
      ToolRail(s),
      h("div", { class: "work" },
        h("div", { class: "stage-row" },
          h("div", { class: "stage" },
            h("canvas", { id: "board", ref: el => { if (el && !el._setup) { el._setup = true; setupCanvas(el, storeRef); } } }),
            h("canvas", { class: "ruler h" }),
            h("canvas", { class: "ruler v" }),
            wide ? TemplateCard(s, doc) : MobileSizeCard(s),
            wide ? ViewCards(s) : MobileViewCard(s),
            wide ? CanvasFloat(s) : MobileFloat(s),
            ZoomCtl(s),
            wide ? LayerCard(s, doc) : null,
            s.layerPreview ? LayerPreview(s, doc) : null,
            s.focus ? h("button", { key: "focusExit", class: "focus-exit", title: "退出专注 (Esc)", onClick: () => storeRef.set(A.toggleFocus) }, icon("minimize", 16), "退出专注 (Esc)") : null,
            wide && s.mirrorPanel ? MirrorPop(s) : null,
            wide ? SelBar(s) : null,
            wide ? ShapeBar(s) : null,
            wide ? ColorGrid(s) : null,
            s.hoverCell ? h("div", { class: "hint" }, `${s.hoverCell.x}, ${s.hoverCell.y}`) : null,
          ),
          asm ? AssemblyPanel(s, doc, used) : null,
        ),
        asm ? null : (wide ? PalBar(s, doc, used) : ColorPanel(s, doc, used)),
      ),
      s.layerPanelOpen ? h("div", { class: "scrim", onClick: () => storeRef.set(st => ({ ...st, layerPanelOpen: false })) }) : null,
    ),
    wide ? null : StatusBar(s, doc, used),
    s.toast ? Toast(s.toast) : null,
    s.confirm ? Confirm(s) : null,
    s.contextMenu ? ContextMenu(s) : null,
    s.dialog ? Dialog(s) : null,
  );
}

// ---------- top bar: logo left; import / export / account menu right ----------
function TopBar(s, wide) {
  const open = d => storeRef.set(st => A.openDialog({ ...st, userMenu: false }, d)), u = s.apiUser;
  const title = u ? `${u.nickname || "用户"} · 剩余 ${u.count ?? "?"} 次` : "未登录";
  return h("header", { class: "topbar" },
    h("div", { class: "brand" }, h("img", { src: "asset:logo", alt: "美旗星" }), h("b", null, "美旗星拼豆")),
    h("div", { class: "spacer" }),
    // 桌面：功能按钮直接排在导航栏上，不再藏进头像菜单
    h("div", { class: "navacts" },
      Btn("新建", "filePlus", () => open({ type: "new" })),
      Btn("打开", "folderOpen", openProject),
      Btn("保存", "save", () => saveProject(s)),
      s.taskUuid ? Btn("保存云端", "cloud", () => saveCloud()) : null,
      h("div", { class: "vsep" }),
      Btn("原图", "image", () => storeRef.set(A.toggleSourceView), { on: s.view === "source", disabled: !s.history.present.source, title: "查看原图 (O)" }),
      Btn("专注", "focus", () => storeRef.set(A.toggleFocus), { on: s.focus, title: "专注模式 (F)" }),
      h("div", { class: "vsep" }),
      Btn("裁剪", "crop", () => open({ type: "crop" })),
      Btn("尺寸", "maximize2", () => open({ type: "resize" })),
      Btn("", "info", () => open({ type: "shortcuts" }), { cls: "icon-only", title: "快捷键" }),
      h("div", { class: "vsep" })),
    Btn("导入", "image", () => open({ type: "import" }), { title: "导入图片", mobOnly: true }),
    Btn("导出", "download", () => open({ type: "export" }), { cls: "primary", mobOnly: true }),
    h("div", { class: "ubadge", title }, u ? `剩 ${u.count ?? "?"} 次` : "未登录"),
    wide ? h("div", { class: "avatar static", title }, u && u.avatar ? h("img", { src: u.avatar, alt: "" }) : icon("user", 18))
      : h("button", { class: "avatar" + (s.userMenu ? " on" : ""), title, onClick: () => storeRef.set(A.toggleUserMenu) },
          u && u.avatar ? h("img", { src: u.avatar, alt: "" }) : icon("user", 18)),
    s.userMenu && !wide ? UserMenu(s, open) : null,
  );
}
function Btn(label, ic, onClick, o = {}) {
  return h("button", { class: "tbtn" + (o.on ? " on" : "") + (o.cls ? " " + o.cls : "") + (o.mobOnly ? " mob-only" : ""), onClick, disabled: !!o.disabled, title: o.title || label },
    icon(ic, 16), label ? h("span", null, label) : null);
}
function UserMenu(s, open) {
  const u = s.apiUser;
  const item = (label, ic, fn) => h("button", { onClick: () => { fn(); } }, icon(ic, 15), label);
  return h("div", { class: "um-wrap", onClick: () => storeRef.set(st => ({ ...st, userMenu: false })) },
    h("div", { class: "umenu", onClick: e => e.stopPropagation() },
      h("div", { class: "um-h" }, h("b", null, u ? u.nickname || "未命名用户" : "未登录"), h("span", null, u ? `剩余 ${u.count ?? "?"} 次生成` : "导入 AI 像素图时自动登录")),
      item("新建图纸", "filePlus", () => open({ type: "new" })),
      item("打开工程 / 图片", "folderOpen", openProject),
      item("保存进度", "save", () => saveProject(s)),
      s.taskUuid ? item("保存云端", "cloud", () => saveCloud()) : null,
      h("div", { class: "sep" }),
      item("裁剪", "crop", () => open({ type: "crop" })),
      item("调整尺寸", "maximize2", () => open({ type: "resize" })),
      item("快捷键", "info", () => open({ type: "shortcuts" })),
    ));
}

// ---------- tool rail (long-press / right-click on 画笔 and 选区 opens the tool's mode menu) ----------
let railHeld = false;
function ToolRail(s) {
  const t = s.tool, set = id => () => { if (railHeld) { railHeld = false; return; } storeRef.set(st => A.setTool(st, id)); };
  const hold = items => {
    let tm = null;
    const show = e => storeRef.set(st => ({ ...st, contextMenu: { x: e.clientX, y: e.clientY, items: items(st), at: Date.now() } }));
    return {
      onPointerdown: e => { if (e.pointerType === "touch") tm = setTimeout(() => { tm = null; railHeld = true; show(e); }, 400); },
      onPointerup: () => clearTimeout(tm), onPointerleave: () => clearTimeout(tm), onPointercancel: () => clearTimeout(tm),
      onContextMenu: e => { e.preventDefault(); show(e); },
    };
  };
  const shapes = [["free", "自由画笔", "pen"], ["line", "直线", "line"], ["rect", "矩形", "rect"], ["circle", "圆形", "circle"]];
  const selModes = [["outline", "智能轮廓（点击）"], ["solid", "同色连选（点击）"], ["rect", "矩形框选"]];
  const shapeMenu = st => shapes.map(([m, label]) => ({ label: (st.brushMode === m ? "✓ " : "") + label, act: x => A.setBrushMode(x, m) }));
  const selMenu = st => selModes.map(([m, label]) => ({ label: (st.selMode === m ? "✓ " : "") + label, act: x => A.setSelMode(x, m) }));
  const badge = { line: "／", rect: "▭", circle: "◯" };
  // [id, 提示, 图标, 短标签(手机端), 长按菜单]
  const items = [["hand", "拖动 (V)", "hand", "移动"], ["select", "选区 (M)", "select", "选区", selMenu], ["pen", "画笔 (B)", "pen", "画笔", shapeMenu], ["eyedropper", "取色 (I)", "eyedropper", "吸色"], ["replace", "替换 (H)", "replace", "替换"], ["eraser", "擦除 (E)", "eraser", "橡皮", shapeMenu], ["deleteColor", "删色 (D)", "trash", "删除"], ["fill", "填充", "bucket", "填充"]];
  const tool = it => h("button", { key: it[0], class: t === it[0] ? "on" : "", title: it[1], onClick: set(it[0]), ...(it[4] ? hold(it[4]) : {}) },
    icon(it[2], 18), h("span", { class: "rl" }, it[3]),
    it[0] === "pen" && s.brushMode !== "free" ? h("i", { class: "badge" }, badge[s.brushMode]) : null,
    it[0] === "select" && s.selMode !== "outline" ? h("i", { class: "badge" }, s.selMode === "solid" ? "同" : "框") : null);
  return h("nav", { class: "rail" },
    items.slice(0, 2).map(tool), h("div", { class: "gap" }),
    items.slice(2).map(tool), h("div", { class: "gap" }),
    h("button", { class: s.mirrorPanel || s.mirrorH || s.mirrorV ? "on" : "", title: "镜像", onClick: () => storeRef.set(A.toggleMirrorPanel) }, icon("mirror", 18), h("span", { class: "rl" }, "镜像"),
    s.mirrorH && !s.mirrorV ? h("i", { class: "badge" }, "左右") : s.mirrorV && !s.mirrorH ? h("i", { class: "badge" }, "上下") : s.mirrorH && s.mirrorV ? h("i", { class: "badge" }, "四向") : null));
}

// ---------- floating cards over the canvas (desktop) ----------
function TemplateCard(s, doc) {
  const size = (k, v) => { const n = Math.max(1, Math.min(200, Math.round(+v || doc[k]))); if (n !== doc[k]) storeRef.set(st => A.resizeDoc(st, k === "width" ? n : st.history.present.width, k === "height" ? n : st.history.present.height)); };
  const gridKey = !s.showGrid ? "none" : s.gridMinor ? "1" : "5";
  return h("div", { class: "tcard" },
    h("div", { class: "tc-title" }, "模板"),
    h("div", { class: "tc-row" },
      h("input", { key: "w" + doc.width, type: "number", min: 1, max: 200, value: doc.width, title: "宽度（格）", onChange: e => size("width", e.target.value) }),
      h("span", { class: "tc-x" }, "×"),
      h("input", { key: "h" + doc.height, type: "number", min: 1, max: 200, value: doc.height, title: "高度（格）", onChange: e => size("height", e.target.value) })),
    h("div", { class: "tc-row chips" }, [29, 52, 104].map(n => h("button", { key: n, class: "chip" + (doc.width === n && doc.height === n ? " on" : ""), onClick: () => storeRef.set(st => A.resizeDoc(st, n, n)) }, n))),
    h("div", { class: "tc-row" }, h("span", { class: "tc-l" }, "网格"),
      h("div", { class: "seg" }, [["none", "无"], ["1", "1x"], ["5", "5x"]].map(([v, label]) => h("button", { key: v, class: gridKey === v ? "on" : "", onClick: () => storeRef.set(st => A.setGridDensity(st, v)) }, label)))),
  );
}
function ViewCards(s) {
  const vc = (on, title, ic, label, fn) => h("button", { class: "vc" + (on ? " on" : ""), title, onClick: () => storeRef.set(fn) }, icon(ic, 16), h("span", null, label));
  return h("div", { class: "vcards" },
    h("div", { class: "vcard" },
      vc(s.showGrid, "切换网格 (G)", "grid", !s.showGrid ? "网格" : s.gridMinor ? "1x" : "5x", A.cycleGrid),
      vc(s.dockPanel === "layer", "图层", "layers", "图层", st => A.toggleDock(st, "layer")),
      vc(s.showNumbers, "显示色号 (A)", "numbers", "色号", A.toggleShowNumbers),
      vc(s.showRulers, "显示标尺 (R)", "ruler", "标尺", A.toggleShowRulers)),
  );
}
function CanvasFloat(s) {
  return h("div", { class: "hist-float" },
    h("button", { title: "撤销 (Ctrl+Z)", disabled: !s.history.past.length, onClick: () => storeRef.set(A.undo) }, icon("undo", 18)),
    h("button", { title: "重做 (Ctrl+Y)", disabled: !s.history.future.length, onClick: () => storeRef.set(A.redo) }, icon("redo", 18)));
}
function ZoomCtl(s) {
  const wide = window.matchMedia("(min-width:901px)").matches;
  return h("div", { class: "zoomctl" },
    h("button", { title: "缩小", onClick: () => storeRef.api?.zoomAt(...stageCenter(), 1 / 1.25) }, icon("zoomOut", 16)),
    h("span", { class: "pct" }, Math.round(s.zoom * 100) + "%"),
    h("button", { title: "放大", onClick: () => storeRef.api?.zoomAt(...stageCenter(), 1.25) }, icon("zoomIn", 16)),
    h("button", { title: "适应窗口", onClick: () => storeRef.api?.fitView() }, icon("fit", 16)),
    wide ? h("button", { class: "mode", title: s.mode === "assembly" ? "回到设计" : "进入拼豆模式", onClick: () => storeRef.set(st => A.setMode(st, st.mode === "assembly" ? "design" : "assembly")) },
      icon(s.mode === "assembly" ? "grid" : "beads", 16), s.mode === "assembly" ? "设计" : "拼装") : null,
  );
}
function stageCenter() { const r = document.getElementById("board").getBoundingClientRect(); return [r.width / 2, r.height / 2]; }

const dockFloat = { x: null, y: null };
function dockDragStart(e) {
  if (e.target.closest("button")) return;
  const pan = e.currentTarget.parentElement, r = pan.getBoundingClientRect();
  if (dockFloat.x === null) { dockFloat.x = r.left; dockFloat.y = r.top; }
  pan.classList.add("floating");
  pan.style.left = dockFloat.x + "px"; pan.style.top = dockFloat.y + "px";
  const ox = dockFloat.x, oy = dockFloat.y, sx = e.clientX, sy = e.clientY, hdr = e.currentTarget;
  hdr.setPointerCapture(e.pointerId);
  const move = ev => {
    dockFloat.x = Math.max(4, Math.min(innerWidth - pan.offsetWidth - 4, ox + ev.clientX - sx));
    dockFloat.y = Math.max(4, Math.min(innerHeight - pan.offsetHeight - 4, oy + ev.clientY - sy));
    pan.style.left = dockFloat.x + "px"; pan.style.top = dockFloat.y + "px";
  };
  hdr.addEventListener("pointermove", move);
  hdr.addEventListener("pointerup", () => { hdr.removeEventListener("pointermove", move); storeRef.set(st => ({ ...st })); }, { once: true });
  e.preventDefault();
}
function dockDragReset(e) { if (e.target.closest("button")) return; dockFloat.x = dockFloat.y = null; storeRef.set(st => ({ ...st })); }
function LayerCard(s, doc) {
  if (s.dockPanel !== "layer") return null;
  const fl = dockFloat.x !== null;
  return h("div", { class: "dock-panel layer-card" + (fl ? " floating" : ""), style: fl ? `left:${dockFloat.x}px;top:${dockFloat.y}px` : "" },
    h("div", { class: "dock-h", title: "拖动移动位置，双击归位", onPointerdown: dockDragStart, onDblclick: dockDragReset }, icon("layers", 14), "图层", h("div", { class: "spacer" }),
      h("button", { class: "icon-btn" + (s.layerPreview ? " on" : ""), title: "悬浮预览", onClick: () => storeRef.set(A.toggleLayerPreview) }, icon("eye", 14)),
      h("button", { class: "icon-btn", title: "合并可见图层", onClick: () => storeRef.set(st => A.mergeLayers(st, st.history.present.layers.filter(l => l.visible).map(l => l.id))) }, icon("merge", 14)),
      h("button", { class: "icon-btn", title: "新建图层", onClick: () => storeRef.set(A.addLayer) }, icon("plus", 14)),
      h("button", { class: "icon-btn", title: "关闭", onClick: () => { dockFloat.x = dockFloat.y = null; storeRef.set(st => ({ ...st, dockPanel: null })); } }, icon("x", 14))),
    h("div", { class: "dock-b" }, [...doc.layers].reverse().map(l => LayerRow(s, l, doc))));
}
function MirrorPop(s) {
  const on = s.mirrorH || s.mirrorV, dir = s.mirrorH && s.mirrorV ? "quad" : s.mirrorV ? "ud" : "lr";
  return h("div", { class: "mirror-pop" },
    h("label", { class: "check" }, h("input", { type: "checkbox", checked: on, onChange: e => storeRef.set(st => A.setMirror(st, e.target.checked ? dir : "off")) }), h("b", null, "镜像绘制")),
    h("div", { class: "seg" }, [["lr", "左右"], ["ud", "上下"], ["quad", "四向"]].map(([m, label]) => h("button", { key: m, class: dir === m && on ? "on" : "", onClick: () => storeRef.set(st => A.setMirror(st, m)) }, label))),
    h("div", { class: "mp-l" }, "镜像图案"),
    h("div", { class: "mp-btns" },
      h("button", { class: "tbtn sm", onClick: () => storeRef.set(st => A.toast(A.flipDoc(st, "h"), "已左右翻转", "ok")) }, icon("flipH", 14), "左右翻转"),
      h("button", { class: "tbtn sm", onClick: () => storeRef.set(st => A.toast(A.flipDoc(st, "v"), "已上下翻转", "ok")) }, icon("flipV", 14), "上下翻转")),
  );
}

// ---------- selection bar / shape bar / similar-colour grid ----------
function rulerOff(s) { return s.showRulers ? 18 : 0; }
function floatBar(top, cx, ...kids) { return h("div", { class: "fbar-wrap", style: `top:${Math.max(8, Math.round(top))}px` }, h("div", { class: "fbar", style: `margin-left:${Math.round(cx)}px` }, ...kids)); }
function barBtn(label, fn, o = {}) { return h("button", { class: o.cls || "", disabled: !!o.disabled, title: o.title || "", onClick: () => storeRef.set(fn) }, label); }
const vsep = () => h("i", { class: "fvsep" });
function SelBar(s) {
  const sel = s.selection, api = storeRef.api;
  if (!sel || !api || !api.cellRect) return null;
  const b = A.selectionBounds(sel); if (!b) return null;
  const flat = D.flatten(s.history.present), ids = new Set(), n = sel.flat().filter(Boolean).length;
  sel.forEach((row, y) => row.forEach((v, x) => { if (v && flat[y][x]) ids.add(flat[y][x]); }));
  const one = ids.size === 1 ? [...ids][0] : null, ro = rulerOff(s), tl = api.cellRect(b.x, b.y), br = api.cellRect(b.x + b.w - 1, b.y + b.h - 1);
  const cx = Math.max(300, Math.min((document.getElementById("board")?.clientWidth || 1200) - 300, tl.x + ro + (br.x + br.size - tl.x) / 2)), top = tl.y + ro - 50;
  const found = {}; sel.forEach((row, y) => row.forEach((v, x) => { if (v && flat[y][x] && one === flat[y][x] && !found.p) found.p = [x, y]; }));
  return floatBar(top, cx,
    h("button", { class: "round" + (s.selArm === "add" ? " on" : ""), title: "单击加减一颗，双击加减周围同色", onClick: () => storeRef.set(st => A.setSelArm(st, "add")) }, "+"),
    h("button", { class: "round" + (s.selArm === "subtract" ? " on" : ""), title: "单击加减一颗，双击加减周围同色", onClick: () => storeRef.set(st => A.setSelArm(st, "subtract")) }, "−"),
    vsep(), h("span", { class: "finfo" }, "[", one ? `色号 ${one}` : "混合选区", "] · ", n, "颗"), vsep(),
    barBtn("同色全选", st => A.selectSameColor(st, found.p[0], found.p[1]), { disabled: !one }),
    vsep(), barBtn("复制", st => A.copySelection(st, false)), vsep(), barBtn("剪切", st => A.copySelection(st, true)),
    s.clipboard ? [vsep(), barBtn("粘贴", st => A.pasteClipboard(st, b.x, b.y))] : null,
    vsep(), barBtn("镜像", st => A.flipSelection(st, "h")), vsep(), barBtn("删除", st => A.deleteSelection(st)),
    vsep(), h("button", { class: "round", title: "取消选择 (Esc)", onClick: () => storeRef.set(A.clearSelection) }, icon("x", 14)));
}
function ShapeBar(s) {
  const d = s.shapeDraft, api = storeRef.api;
  if (!d || !api || !api.cellRect) return null;
  const ro = rulerOff(s), tl = api.cellRect(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1)), br = api.cellRect(Math.max(d.x0, d.x1), Math.max(d.y0, d.y1));
  const cx = Math.max(CLIP, Math.min((document.getElementById("board")?.clientWidth || 1200) - CLIP, tl.x + ro + (br.x + br.size - tl.x) / 2));
  const tog = (k, label) => h("button", { class: "tog" + (d[k] ? " on" : ""), onClick: () => storeRef.set(st => A.patchShapeDraft(st, { [k]: !st.shapeDraft[k] })) }, label);
  return floatBar(br.y + ro + br.size + 10, cx,
    tog("filled", d.filled ? "实心" : "空心"), tog("ratio", "1:1"),
    vsep(), h("button", { class: "round ok", title: "确认 (Enter)", onClick: () => storeRef.set(A.commitShape) }, icon("check", 14)),
    h("button", { class: "round", title: "取消 (Esc)", onClick: () => storeRef.set(A.cancelShape) }, icon("x", 14)));
}
function ColorGrid(s) {
  const g = s.colorGrid, api = storeRef.api;
  if (!g || !api || !api.cellRect) return null;
  const key = (s.beanPalettes || []).some(p => p.key === s.colorLimit) ? s.colorLimit : s.colorLimit === "280" || s.colorLimit === "291" ? "mard291" : "mard221";
  let pal = allowedColorIds(key);
  if (s.colorFilter) { const it = new Set([...pal].filter(id => s.colorFilter.has(id))); if (it.size) pal = it; }
  const around = similarColors(g.sourceId, 8, pal).map(c => c.id), r = api.cellRect(g.x, g.y), ro = rulerOff(s);
  const left = Math.max(4, r.x + ro + r.size / 2 - 62), top = Math.max(4, r.y + ro + r.size + 8);
  const sw = id => { const c = COLOR_MAP.get(id); return h("button", { key: id, class: "cg-sw" + (id === g.sourceId ? " src" : ""), style: `background:${c.hex}`, title: `${id} ${c.hex}${c.name && c.name !== id ? " " + c.name : ""}`, onClick: () => storeRef.set(st => { const x = g.action === "replace" ? A.replaceColorEverywhere(st, g.sourceId, id) : A.setColor(st, id); return { ...x, colorGrid: null }; }) }, h("span", null, id)); };
  const more = e => { const b = e.currentTarget.getBoundingClientRect(); storeRef.set(st => ({ ...st, colorGrid: null })); api.menuAt(b.right, b.bottom); };
  return h("div", { class: "cgrid", style: `left:${Math.round(left)}px;top:${Math.round(top)}px` },
    h("div", { class: "cg-cap" }, g.action === "replace" ? `选择相似色替换 ${g.sourceId}` : "选择相似色绘画"),
    h("div", { class: "cg-grid" }, around.slice(0, 4).map(sw), sw(g.sourceId), around.slice(4).map(sw)),
    h("button", { class: "cg-more", title: "更多操作", onClick: more }, "更多⋯"));
}

// ---------- mobile floating cards ----------
function MobileSizeCard(s) {
  const doc = s.history.present;
  return h("div", { class: "mob-size" },
    h("div", { class: "ms-row" }, h("span", null, "W"), h("b", null, doc.width), h("span", null, "H"), h("b", null, doc.height)),
    h("div", { class: "ms-row" },
      h("button", { class: "ms-size", title: "调整尺寸", onClick: () => storeRef.set(st => A.openDialog(st, { type: "resize" })) }, `${doc.width}x${doc.height} `, icon("chevronDown", 12)),
      h("button", { class: "ms-ic" + (s.showGrid ? " on" : ""), title: "网格", onClick: () => storeRef.set(A.cycleGrid) }, icon("grid", 15)),
    ),
  );
}
function MobileViewCard(s) {
  return h("div", { class: "mob-view" },
    h("button", { class: "mv-ic" + (s.showGrid ? " on" : ""), title: "网格", onClick: () => storeRef.set(A.cycleGrid) }, icon("grid", 16)),
    h("button", { class: "mv-ic" + (s.showNumbers ? " on" : ""), title: "色号", onClick: () => storeRef.set(A.toggleShowNumbers) }, icon("numbers", 16)),
    h("button", { class: "mv-ic" + (s.showRulers ? " on" : ""), title: "标尺", onClick: () => storeRef.set(A.toggleShowRulers) }, icon("ruler", 16)),
    h("button", { class: "mv-ic" + (s.mode === "assembly" ? " on" : ""), title: s.mode === "assembly" ? "回到设计" : "拼豆模式", onClick: () => storeRef.set(st => A.setMode(st, st.mode === "assembly" ? "design" : "assembly")) }, icon("beads", 16)),
    h("button", { class: "mv-ic", title: "图层", onClick: () => storeRef.set(A.toggleLayerPanel) }, icon("layers", 16)),
  );
}
function MobileFloat(s) {
  return h("div", { class: "mob-float" },
    h("div", { class: "mf-group" },
      h("button", { title: "撤销", disabled: !s.history.past.length, onClick: () => storeRef.set(A.undo) }, icon("undo", 18)),
      h("button", { title: "重做", disabled: !s.history.future.length, onClick: () => storeRef.set(A.redo) }, icon("redo", 18)),
    ),
    h("div", { class: "mf-group" },
      h("button", { class: s.view === "source" ? "on" : "", title: "查看原图", disabled: !s.history.present.source, onClick: () => storeRef.set(A.toggleSourceView) }, icon("image", 18)),
      h("button", { class: s.focus ? "on" : "", title: "专注模式", onClick: () => storeRef.set(A.toggleFocus) }, icon("focus", 18))),
    h("div", { class: "mf-group" },
      h("button", { title: "适应窗口", onClick: () => storeRef.api?.fitView() }, icon("fit", 18)),
      h("button", { class: "mf-color", title: "色卡 / 进度", onClick: () => storeRef.set(A.toggleColorPanel) }, icon("palette", 18)),
    ),
  );
}

// ---------- layers (mobile drawer) ----------
function LayersPanel(s, doc) {
  const layers = [...doc.layers].reverse();
  return h("aside", { class: "side left" + (s.layerPanelOpen ? " open" : "") },
    h("div", { class: "pane", style: "flex:1" },
      h("div", { class: "pane-h" }, icon("layers", 14), "图层", h("div", { class: "spacer" }),
        h("button", { class: "icon-btn" + (s.layerPreview ? " on" : ""), title: "悬浮预览", onClick: () => storeRef.set(A.toggleLayerPreview) }, icon("eye", 15)),
        h("button", { class: "icon-btn", title: "合并可见图层", onClick: () => storeRef.set(st => A.mergeLayers(st, st.history.present.layers.filter(l => l.visible).map(l => l.id))) }, icon("merge", 15)),
        h("button", { class: "icon-btn", title: "新建图层", onClick: () => storeRef.set(A.addLayer) }, icon("plus", 15))),
      h("div", { class: "pane-b tight" }, layers.map(l => LayerRow(s, l, doc))),
    ),
  );
}
function LayerRow(s, l, doc) {
  const on = l.id === doc.activeLayerId;
  const stop = fn => e => { e.stopPropagation(); fn(); };
  return h("div", { key: l.id, class: "layer" + (on ? " on" : "") + (l.locked ? " locked" : "") + (!l.visible ? " hidden" : ""), onClick: () => storeRef.set(st => A.setActiveLayer(st, l.id)) },
    h("div", { class: "thumb" }, h("canvas", { width: 40, height: 40, ref: el => { if (el) drawThumb(el, l, doc); } })),
    h("div", { class: "meta" },
      h("div", { class: "name", onDblClick: stop(() => storeRef.set(st => A.openDialog(st, { type: "renameLayer", id: l.id, name: l.name }))) }, l.name, " ", h("a", { class: "rn", href: "#", onClick: stop(() => storeRef.set(st => A.openDialog(st, { type: "renameLayer", id: l.id, name: l.name }))), title: "重命名" }, "✎")),
      h("div", { class: "sub" }, `${l.grid.flat().filter(Boolean).length} 颗`),
    ),
    h("div", { class: "acts" },
      h("button", { class: "icon-btn", title: l.locked ? "解锁" : "锁定", onClick: stop(() => storeRef.set(st => A.setLayerLocked(st, l.id, !l.locked))) }, icon(l.locked ? "lock" : "unlock", 14)),
      h("button", { class: "icon-btn", title: l.visible ? "隐藏" : "显示", onClick: stop(() => storeRef.set(st => A.setLayerVisible(st, l.id, !l.visible))) }, icon(l.visible ? "eye" : "eyeOff", 14)),
    ),
    on ? h("div", { class: "opacity" }, h("input", { type: "range", min: 0, max: 1, step: .05, value: l.opacity, onChange: e => storeRef.set(st => A.setLayerOpacity(st, l.id, +e.target.value)), onInput: e => storeRef.set(st => A.setLayerOpacity(st, l.id, +e.target.value)) }), h("span", null, Math.round(l.opacity * 100) + "%")) : null,
    on ? h("div", { class: "opacity btns" },
      h("button", { class: "tbtn sm", onClick: stop(() => storeRef.set(st => A.duplicateLayer(st, l.id))) }, icon("copy", 13), "复制"),
      h("button", { class: "tbtn sm", onClick: stop(() => storeRef.set(st => A.moveLayerUp(st, l.id))) }, icon("chevronUp", 13), "上移"),
      h("button", { class: "tbtn sm", onClick: stop(() => storeRef.set(st => A.moveLayerDown(st, l.id))) }, icon("chevronDown", 13), "下移"),
      h("button", { class: "tbtn sm", onClick: stop(() => storeRef.set(st => A.deleteLayer(st, l.id))) }, icon("trash", 13), "删除"),
    ) : null,
  );
}
function drawThumb(el, layer, doc) {
  const ctx = el.getContext("2d"), w = el.width, ht = el.height;
  ctx.clearRect(0, 0, w, ht);
  ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity ?? 1));
  const cs = Math.min(w / doc.width, ht / doc.height), ox = (w - cs * doc.width) / 2, oy = (ht - cs * doc.height) / 2;
  for (let y = 0; y < doc.height; y++) for (let x = 0; x < doc.width; x++) { const c = layer.grid[y][x]; if (!c) continue; const col = COLOR_MAP.get(c); if (col) { ctx.fillStyle = col.hex; ctx.fillRect(ox + x * cs, oy + y * cs, cs, cs); } }
}

// ---------- 图层悬浮预览（常驻浮层，可拖动、←/→ 切层） ----------
const previewPos = { x: null, y: null };
function previewDragStart(e) {
  if (e.target.closest("button")) return;
  const el = e.currentTarget.parentElement, r = el.getBoundingClientRect();
  if (previewPos.x === null) { previewPos.x = r.left; previewPos.y = r.top; }
  el.style.left = previewPos.x + "px"; el.style.top = previewPos.y + "px"; el.style.right = "auto";
  const ox = previewPos.x, oy = previewPos.y, sx = e.clientX, sy = e.clientY, hdr = e.currentTarget;
  hdr.setPointerCapture(e.pointerId);
  const move = ev => {
    previewPos.x = Math.max(4, Math.min(innerWidth - el.offsetWidth - 4, ox + ev.clientX - sx));
    previewPos.y = Math.max(4, Math.min(innerHeight - el.offsetHeight - 4, oy + ev.clientY - sy));
    el.style.left = previewPos.x + "px"; el.style.top = previewPos.y + "px";
  };
  hdr.addEventListener("pointermove", move);
  hdr.addEventListener("pointerup", () => hdr.removeEventListener("pointermove", move), { once: true });
  e.preventDefault();
}
function LayerPreview(s, doc) {
  const l = doc.layers.find(x => x.id === doc.activeLayerId) || doc.layers[0];
  const idx = doc.layers.findIndex(x => x.id === l.id);
  const step = d => storeRef.set(st => A.setActiveLayer(st, doc.layers[(idx + d + doc.layers.length) % doc.layers.length].id));
  const multi = doc.layers.length > 1;
  return h("div", { class: "layer-preview", style: previewPos.x !== null ? `left:${previewPos.x}px;top:${previewPos.y}px;right:auto` : "" },
    h("div", { class: "lp-h", title: "拖动移动位置", onPointerdown: previewDragStart },
      icon("eye", 13), h("b", null, l.name), h("div", { class: "spacer" }),
      h("button", { class: "icon-btn", title: "上一个图层", disabled: !multi, onClick: () => step(-1) }, icon("chevronLeft", 13)),
      h("button", { class: "icon-btn", title: "下一个图层", disabled: !multi, onClick: () => step(1) }, icon("chevronRight", 13)),
      h("button", { class: "icon-btn", title: "关闭", onClick: () => storeRef.set(A.toggleLayerPreview) }, icon("x", 13))),
    h("canvas", { width: 220, height: 220, ref: el => { if (el) drawThumb(el, l, doc); } }),
    h("div", { class: "lp-f" }, `${idx + 1} / ${doc.layers.length} · ${l.locked ? "已锁定" : l.visible ? "可见" : "已隐藏"} · ${Math.round((l.opacity ?? 1) * 100)}%`),
  );
}

// ---------- colour palette: bottom bar (desktop) / bottom sheet (mobile) ----------
function colorList(s, used) {
  const pal = (s.beanPalettes && s.beanPalettes.length) ? s.beanPalettes : [{ key: "mard221", title: "MARD 221 色" }, { key: "mard291", title: "MARD 291 色" }];
  const curKey = pal.some(p => p.key === s.colorLimit) ? s.colorLimit : (s.colorLimit === "280" || s.colorLimit === "291" ? "mard291" : "mard221");
  let allowed = allowedColorIds(curKey);
  if (s.colorFilter) {
    const inter = new Set([...allowed].filter(id => s.colorFilter.has(id)));
    allowed = inter.size ? inter : new Set(s.colorFilter);
  }
  let list = COLORS;
  if (s.paletteTab === "used") list = list.filter(c => used.has(c.id));
  else list = list.filter(c => allowed.has(c.id));
  if (s.paletteSearch) { const q = s.paletteSearch.toLowerCase(); list = list.filter(c => c.id.toLowerCase().includes(q) || c.hex.toLowerCase().includes(q) || (c.name && c.name.toLowerCase().includes(q))); }
  if (s.paletteSort === "count") list = [...list].sort((a, b) => (used.get(b.id) || 0) - (used.get(a.id) || 0) || a.id.localeCompare(b.id, undefined, { numeric: true }));
  else list = [...list].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  return { list, cur: COLOR_MAP.get(s.colorId), sim: similarColors(s.colorId, 8, allowed, 30), pal, curKey };
}
function Swatch(s, c, used, big) {
  const n = used.get(c.id) || 0, lum = (c.rgb.r * 299 + c.rgb.g * 587 + c.rgb.b * 114) / 1000;
  return h("button", { key: c.id, class: "sw" + (s.colorId === c.id ? " on" : ""), style: `background:${c.hex}`, title: `${c.id} ${c.hex}${c.name && c.name !== c.id ? " " + c.name : ""}${n ? ` · 数量：${n}` : ""}`, onClick: () => storeRef.set(st => A.setColor(st, c.id)) },
    h("span", { style: `color:${lum > 140 ? "#000" : "#fff"}` }, c.id), n ? h("i", { class: "cnt" }, big ? `数量：${n}` : n) : null);
}
function PalBar(s, doc, used) {
  const { list, cur, sim, pal, curKey } = colorList(s, used), big = s.paletteBig;
  return h("div", { class: "pal-bar" + (big ? " big" : "") },
    h("div", { class: "pb-h" },
      h("div", { class: "seg" },
        h("button", { class: s.paletteTab === "all" ? " on" : "", onClick: () => storeRef.set(st => A.setPaletteTab(st, "all")) }, "全部"),
        h("button", { class: s.paletteTab === "used" ? " on" : "", onClick: () => storeRef.set(st => A.setPaletteTab(st, "used")) }, "已用 ", used.size)),
      s.colorFilter ? h("button", { class: "filter-chip", title: "清除限定色板", onClick: () => storeRef.set(A.clearColorFilter) }, `限定 ${s.colorFilter.size} 色`, icon("x", 12)) : null,
      h("label", { class: "pal-cap", title: "切换色卡" }, h("span", null, (pal.find(p => p.key === curKey) || {}).title || curKey), icon("chevronDown", 13),
        h("select", { value: curKey, onChange: e => storeRef.set(st => A.setColorLimit(st, e.target.value)) }, pal.map(p => h("option", { key: p.key, value: p.key }, p.title)))),
      h("div", { class: "pb-search" }, icon("search", 14), h("input", { type: "search", placeholder: "搜索色号 / 色值 / 名称", value: s.paletteSearch, onInput: e => storeRef.set(st => A.setPaletteSearch(st, e.target.value)) })),
      h("button", { class: "pb-sort" + (s.paletteSort === "count" ? " on" : ""), title: "排序：色号 ↔ 数量", onClick: () => storeRef.set(st => A.setPaletteSort(st, st.paletteSort === "count" ? "id" : "count")) }, icon("sort", 14), s.paletteSort === "count" ? "数量" : "色号"),
      h("div", { class: "spacer" }),
      h("div", { class: "pb-cur", title: "当前颜色（右侧为相似色）" }, h("i", { style: `background:${cur ? cur.hex : "#000"}` }), h("b", null, cur ? cur.id : "—"), h("span", null, cur && cur.name && cur.name !== cur.id ? cur.name : cur ? cur.hex : ""),
        h("span", { class: "sim" }, sim.map(c => h("button", { key: c.id, title: `${c.id} ${c.hex}`, style: `background:${c.hex}`, onClick: () => storeRef.set(st => A.setColor(st, c.id)) })))),
      h("button", { class: "pb-exp", onClick: () => storeRef.set(A.togglePaletteBig) }, icon(big ? "collapse" : "expand", 14), big ? "收起色板" : "展开大色板"),
    ),
    list.length ? h("div", { class: "pb-swatches" }, list.map(c => Swatch(s, c, used, big))) : h("div", { class: "pb-empty" }, "没有匹配的颜色"),
  );
}
function ColorPanel(s, doc, used) {
  const { list, cur, sim, pal, curKey } = colorList(s, used);
  return h("aside", { class: "side" + (s.colorPanelOpen ? " open" : "") },
    h("div", { class: "sheet-grip" }, h("span", { class: "grip-bar" }), h("button", { class: "grip-btn", title: "收起", onClick: () => storeRef.set(A.toggleColorPanel) }, icon("chevronDown", 16))),
    h("div", { class: "cur" },
      h("div", { class: "box", style: `background:${cur ? cur.hex : "#000"}` }),
      h("div", { class: "info" },
        h("div", { class: "id" }, cur ? cur.id : "—", cur && cur.name && cur.name !== cur.id ? h("span", { class: "nm" }, " ", cur.name) : null),
        h("div", { class: "hex" }, cur ? cur.hex : ""),
        h("div", { class: "sim" }, sim.map(c => h("button", { key: c.id, title: `${c.id}${c.name && c.name !== c.id ? " " + c.name : ""} ${c.hex}`, style: `background:${c.hex}`, onClick: () => storeRef.set(st => A.setColor(st, c.id)) }))),
      ),
    ),
    h("div", { class: "pane", style: "flex:1" },
      h("div", { class: "pane-h" },
        h("div", { class: "seg", style: "flex:1" },
          h("button", { class: s.paletteTab === "all" ? " on" : "", onClick: () => storeRef.set(st => A.setPaletteTab(st, "all")) }, "全部"),
          h("button", { class: s.paletteTab === "used" ? " on" : "", onClick: () => storeRef.set(st => A.setPaletteTab(st, "used")) }, "已用 " + used.size),
        ),
        s.colorFilter ? h("button", { class: "filter-chip", title: "清除限定色板", onClick: () => storeRef.set(A.clearColorFilter) }, `限定 ${s.colorFilter.size} 色`, icon("x", 12)) : null,
        h("button", { class: "icon-btn" + (s.paletteSort === "count" ? " on" : ""), title: "按用量排序", onClick: () => storeRef.set(st => A.setPaletteSort(st, st.paletteSort === "count" ? "id" : "count")) }, icon("sort", 15)),
      ),
      h("div", { class: "pane-b" },
        h("div", { class: "opt" },
          h("input", { type: "search", placeholder: "搜索色号 / 色值 / 名称", value: s.paletteSearch, onInput: e => storeRef.set(st => A.setPaletteSearch(st, e.target.value)) }),
        ),
        h("div", { class: "opt" },
          h("label", null, "色卡"), h("select", { value: curKey, onChange: e => storeRef.set(st => A.setColorLimit(st, e.target.value)) }, pal.map(p => h("option", { key: p.key, value: p.key }, p.title))),
        ),
        list.length ? h("div", { class: "swatches" }, list.map(c => Swatch(s, c, used, false))) : h("div", { class: "empty" }, "没有匹配的颜色"),
      ),
    ),
  );
}

// ---------- assembly ----------
function AssemblyPanel(s, doc, used) {
  const prog = A.assemblyProgress(s);
  const ids = [...used.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const doneTotal = [...prog.values()].reduce((a, e) => a + e.done, 0), total = [...used.values()].reduce((a, b) => a + b, 0);
  const pct = total ? Math.round(doneTotal / total * 100) : 0;
  const sel = s.assemblySelected;
  return h("aside", { class: "side" + (s.colorPanelOpen ? " open" : "") },
    h("div", { class: "sheet-grip" }, h("span", { class: "grip-bar" }), h("button", { class: "grip-btn", title: "收起", onClick: () => storeRef.set(A.toggleColorPanel) }, icon("chevronDown", 16))),
    h("div", { class: "pane", style: "flex:1" },
      h("div", { class: "pane-h" }, icon("beads", 14), "拼装进度", h("div", { class: "spacer" }),
        h("button", { class: "icon-btn", title: "重置进度", onClick: () => storeRef.set(A.resetAssembly) }, icon("reset", 15))),
      h("div", { class: "pane-b" },
        h("div", { class: "asm" },
          h("div", { class: "asm-h" }, h("b", null, pct + "%"), h("span", null, `${doneTotal} / ${total} 颗`)),
          h("div", { class: "bar" }, h("i", { style: `width:${pct}%` })),
          sel ? h("div", { class: "note", style: "margin-top:8px" }, "已选中 ", h("b", null, sel), "，左键点格子标记完成，右键点其他色取消选中。") : h("div", { class: "note", style: "margin-top:8px" }, "点击色号只高亮该色；左键点格子标记完成 / 取消。"),
          h("div", { class: "asm-list" }, ids.map(id => {
            const e = prog.get(id), col = COLOR_MAP.get(id), on = sel === id;
            return h("button", { key: id, class: "asm-it" + (on ? " on" : "") + (e.done >= e.total ? " done" : ""), onClick: () => storeRef.set(st => A.setAssemblySelected(st, id)) },
              h("i", { style: `background:${col.hex}` }),
              h("span", { class: "id" }, id),
              h("span", { class: "cnt" }, e.done >= e.total ? "✓" : `${e.done}/${e.total}`));
          })),
        ),
      ),
    ),
  );
}

// ---------- status (mobile) / overlays ----------
function StatusBar(s, doc, used) {
  const total = [...used.values()].reduce((a, b) => a + b, 0);
  return h("footer", { class: "status" },
    h("span", null, h("b", null, `${doc.width} × ${doc.height}`)),
    h("span", null, "已用 ", h("b", null, used.size), " 色 / ", h("b", null, total), " 颗"),
    h("div", { class: "spacer" }),
    h("button", { class: "tbtn sm mob-only", onClick: () => storeRef.set(st => A.toggleLayerPanel(st)) }, "图层"),
    h("button", { class: "tbtn sm", onClick: () => storeRef.set(st => A.toggleColorPanel(st)) }, s.mode === "assembly" ? "进度" : "色卡"),
    h("button", { class: "tbtn sm", onClick: () => storeRef.set(st => A.openDialog(st, { type: "shortcuts" })) }, "快捷键"),
  );
}
function Toast(t) {
  return h("div", { key: t.id, class: "toast " + (t.kind || "info"), onClick: () => storeRef.set(st => A.clearToast(st, t.id)), ref: el => { if (el && !el._t) { el._t = setTimeout(() => { el._t = null; storeRef.set(st => A.clearToast(st, t.id)); }, 2500); } } }, t.msg);
}
function Confirm(s) {
  return h("div", { class: "overlay", onClick: () => storeRef.set(st => A.answerConfirm(st, false)) },
    h("div", { class: "dlg", style: "width:min(420px,92vw)", onClick: e => e.stopPropagation() },
      h("div", { class: "dlg-h" }, "请确认"),
      h("div", { class: "dlg-b" }, s.confirm.msg),
      h("div", { class: "dlg-f" },
        h("button", { class: "tbtn", onClick: () => storeRef.set(st => A.answerConfirm(st, false)) }, "取消"),
        h("button", { class: "tbtn primary", onClick: () => storeRef.set(st => A.answerConfirm(st, true)) }, "确定"),
      ),
    ),
  );
}
function ContextMenu(s) {
  const m = s.contextMenu;
  const openedAt = m.at || Date.now();
  return h("div", { class: "overlay", style: "background:transparent", onClick: () => { if (Date.now() - openedAt < 350) return; storeRef.set(st => ({ ...st, contextMenu: null })); } },
    h("div", { class: "ctx", style: `left:${Math.min(m.x, innerWidth - 190)}px;top:${Math.min(m.y, innerHeight - 330)}px`, onClick: e => e.stopPropagation() },
      m.items.map((it, i) => it.sep ? h("div", { key: "s" + i, class: "sep" }) : h("button", { key: i, disabled: it.disabled, onClick: () => { storeRef.set(st => ({ ...st, contextMenu: null })); storeRef.set(it.act); } }, it.label)),
    ),
  );
}
function Dialog(s) {
  const d = s.dialog, close = () => storeRef.set(A.closeDialog);
  const body = d.type === "export" ? ExportDialog(s) : d.type === "import" ? ImportDialog(s) : d.type === "imgCrop" ? ImageCropDialog(s) : d.type === "crop" ? CropDialog(s) : d.type === "resize" ? ResizeDialog(s) : d.type === "new" ? NewDialog(s) : d.type === "shortcuts" ? ShortcutsDialog(s) : RenameDialog(s, d);
  return h("div", { class: "overlay", onClick: close }, h("div", { class: "dlg" + (d.type === "export" || d.type === "import" || d.type === "imgCrop" ? " wide" : ""), onClick: e => e.stopPropagation() }, body));
}

function RenameDialog(s, d) {
  const val = d.name ?? "";
  const commit = () => { storeRef.set(st => A.renameLayer(st, d.id, (st.dialog && st.dialog.name) || "")); storeRef.set(A.closeDialog); };
  return h("div", { style: "display:contents" },
    h("div", { class: "dlg-h" }, "重命名图层", h("div", { class: "spacer" }), h("button", { class: "icon-btn", onClick: () => storeRef.set(A.closeDialog) }, icon("x", 16))),
    h("div", { class: "dlg-b" }, h("input", { type: "text", value: val, autoFocus: true, onInput: e => storeRef.set(st => ({ ...st, dialog: { ...st.dialog, name: e.target.value } })), onKeyDown: e => { if (e.key === "Enter") commit(); } })),
    h("div", { class: "dlg-f" }, h("button", { class: "tbtn", onClick: () => storeRef.set(A.closeDialog) }, "取消"), h("button", { class: "tbtn primary", onClick: commit }, "确定")),
  );
}

function saveProject(s) {
  downloadText(JSON.stringify(D.documentToJson(s.history.present)), `美旗星拼豆-${s.history.present.width}x${s.history.present.height}.json`);
}
