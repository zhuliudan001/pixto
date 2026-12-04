// Root view
import { h } from "./ui.js";
import { icon } from "./icons.js";
import { COLORS, COLOR_MAP, allowedColorIds, similarColors } from "./colors.js";
import * as D from "./doc.js";
import * as A from "./state.js";
import { setupCanvas } from "./canvas.js";
import { storeRef, openFile, fileToDataUrl, downloadText } from "./shared.js";
import { ExportDialog, ImportDialog, CropDialog, ResizeDialog, NewDialog, ShortcutsDialog, saveCloud } from "./dialogs.js";

export function App(s) {
  const doc = s.history.present;
  const used = A.countUsed(doc);
  return h("div", { id: "app" },
    TopBar(s),
    h("div", { class: "main" + (s.showRulers ? " rulers-on" : "") },
      LayersPanel(s, doc),
      ToolRail(s),
      h("div", { class: "stage" },
        h("canvas", { id: "board", style: "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none", ref: el => { if (el && !el._setup) { el._setup = true; setupCanvas(el, storeRef); } } }),        ZoomCtl(s),
        s.hoverCell ? h("div", { class: "hint" }, `${s.hoverCell.x}, ${s.hoverCell.y}`) : null,
      ),
      s.mode === "assembly" ? AssemblyPanel(s, doc, used) : ColorPanel(s, doc, used),
      s.layerPanelOpen || s.colorPanelOpen ? h("div", { class: "scrim", onClick: () => setOpt(st => ({ ...st, layerPanelOpen: window.innerWidth > 900, colorPanelOpen: window.innerWidth > 900 })) }) : null,
    ),
    StatusBar(s, doc, used),
    s.toast ? Toast(s.toast) : null,
    s.confirm ? Confirm(s) : null,
    s.contextMenu ? ContextMenu(s) : null,
    s.dialog ? Dialog(s) : null,
  );
}

function TopBar(s) {
  return h("header", { class: "topbar" },
    h("div", { class: "brand" }, h("img", { src: "asset:logo", alt: "美旗星" }), h("b", null, "美旗星拼豆"), h("span", { class: "sub" }, "离线版")),
    s.apiUser ? h("span", { class: "sub", style: "white-space:nowrap" }, `${s.apiUser.nickname || "游客"} · 剩 ${s.apiUser.count ?? "?"} 次`) : null,
    h("div", { class: "vsep" }),
    Btn("新建", "plus", () => storeRef.set(st => A.openDialog(st, { type: "new" }))),
    Btn("打开", "open", () => openFile(".json,application/json,image/png", async f => {
      if (/image\/png/.test(f.type)) { const url = await fileToDataUrl(f); storeRef.set(st => A.openImportWith(st, url, f.name)); return; }
      try { const doc = D.documentFromJson(JSON.parse(await f.text())); storeRef.set(st => A.importDoc(st, doc)); }
      catch (e) { storeRef.set(st => A.toast(st, "打开失败：" + e.message, "err")); }
    })),
    Btn("保存", "save", () => saveProject(s)),
    s.taskUuid ? Btn("保存云端", "share", () => saveCloud()) : null,
    h("div", { class: "vsep" }),
    Btn("撤销", "undo", () => storeRef.set(A.undo), { disabled: !s.history.past.length }),
    Btn("重做", "redo", () => storeRef.set(A.redo), { disabled: !s.history.future.length }),
    h("div", { class: "vsep" }),
    Btn("导入图片", "image", () => storeRef.set(st => A.openDialog(st, { type: "import" }))),
    Btn("裁剪", "crop", () => storeRef.set(st => A.openDialog(st, { type: "crop" }))),
    Btn("尺寸", "expand", () => storeRef.set(st => A.openDialog(st, { type: "resize" }))),
    h("div", { class: "vsep" }),
    Btn("设计", "pencil", () => storeRef.set(st => A.setMode(st, "design")), { on: s.mode === "design" }),
    Btn("拼装", "beads", () => storeRef.set(st => A.setMode(st, "assembly")), { on: s.mode === "assembly" }),
    h("div", { class: "vsep" }),
    Btn("导出", "download", () => storeRef.set(st => A.openDialog(st, { type: "export" })), { cls: "primary" }),
    Btn("", "maximize", () => storeRef.api?.fitView(), { cls: "icon-only", title: "适应窗口" }),
  );
}

function Btn(label, ic, onClick, o = {}) {
  return h("button", { class: "tbtn" + (o.on ? " on" : "") + (o.cls ? " " + o.cls : ""), onClick, disabled: !!o.disabled, title: o.title || label },
    icon(ic, 16), label ? h("span", null, label) : null);
}

function ToolRail(s) {
  const t = s.tool;
  const items = [["hand", "抓手 (H)"], ["select", "选择 (S)"], ["eyedropper", "吸管 (I)"], ["fill", "填充 (G)"], "gap", ["pen", "画笔 (B)"], ["eraser", "橡皮 (E)"], ["replace", "替换颜色 (R)"], ["deleteColor", "删除颜色 (D)"]];
  return h("nav", { class: "rail" },
    items.map(([id, title]) => id === "gap" ? h("div", { class: "gap" }) :
      h("button", { key: id, class: t === id ? "on" : "", title, onClick: () => storeRef.set(st => A.setTool(st, id)) }, icon(id === "deleteColor" ? "trash" : id === "fill" ? "bucket" : id, 18))),
    h("div", { class: "gap" }),
    h("button", { class: s.mirrorH ? "on" : "", title: "水平镜像", onClick: () => storeRef.set(A.toggleMirrorH) }, icon("mirror", 18)),
    h("button", { class: s.mirrorV ? "on" : "", title: "垂直镜像", onClick: () => storeRef.set(A.toggleMirrorV) }, icon("mirrorV", 18)),
  );
}

function ZoomCtl(s) {
  return h("div", { class: "zoomctl" },
    h("button", { title: "缩小", onClick: () => storeRef.api?.zoomAt(...stageCenter(), 1 / 1.25) }, icon("zoomOut", 16)),
    h("span", { class: "pct" }, Math.round(s.zoom * 100) + "%"),
    h("button", { title: "放大", onClick: () => storeRef.api?.zoomAt(...stageCenter(), 1.25) }, icon("zoomIn", 16)),
    h("button", { title: "适应窗口", onClick: () => storeRef.api?.fitView() }, icon("fit", 16)),
  );
}
function stageCenter() { const r = document.getElementById("board").getBoundingClientRect(); return [r.width / 2, r.height / 2]; }

// ---------- layers ----------
function LayersPanel(s, doc) {
  const layers = [...doc.layers].reverse();
  return h("aside", { class: "side left" + (s.layerPanelOpen ? " open" : "") },
    h("div", { class: "pane", style: "flex:1" },
      h("div", { class: "pane-h" }, icon("layers", 14), "图层", h("div", { class: "spacer" }),
        h("button", { class: "icon-btn", title: "合并可见图层", onClick: () => storeRef.set(st => A.mergeLayers(st, st.history.present.layers.filter(l => l.visible).map(l => l.id))) }, icon("merge", 15)),
        h("button", { class: "icon-btn", title: "新建图层", onClick: () => storeRef.set(A.addLayer) }, icon("plus", 15))),
      h("div", { class: "pane-b tight" }, layers.map(l => LayerRow(s, l, doc))),
    ),
    h("div", { class: "pane" },
      h("div", { class: "pane-h" }, "视图"),
      h("div", { class: "pane-b" },
        ToggleRow("显示网格", s.showGrid, A.toggleShowGrid),
        ToggleRow("显示标尺", s.showRulers, A.toggleShowRulers),
        ToggleRow("显示色号", s.showNumbers, A.toggleShowNumbers),
      ),
    ),
  );
}
function ToggleRow(label, on, action) {
  return h("label", { class: "check" }, h("input", { type: "checkbox", checked: on, onChange: () => storeRef.set(action) }), label);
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
      h("button", { class: "tbtn sm", onClick: stop(() => storeRef.set(st => A.moveLayerUp(st, l.id))) }, icon("chevronLeft", 13), "上移"),
      h("button", { class: "tbtn sm", onClick: stop(() => storeRef.set(st => A.moveLayerDown(st, l.id))) }, icon("chevronRight", 13), "下移"),
      h("button", { class: "tbtn sm", onClick: stop(() => storeRef.set(st => A.deleteLayer(st, l.id))) }, icon("trash", 13), "删除"),
    ) : null,
  );
}
function drawThumb(el, layer, doc) {
  const ctx = el.getContext("2d"), w = el.width, ht = el.height;
  ctx.clearRect(0, 0, w, ht);
  const cs = Math.min(w / doc.width, ht / doc.height), ox = (w - cs * doc.width) / 2, oy = (ht - cs * doc.height) / 2;
  for (let y = 0; y < doc.height; y++) for (let x = 0; x < doc.width; x++) { const c = layer.grid[y][x]; if (!c) continue; const col = COLOR_MAP.get(c); if (col) { ctx.fillStyle = col.hex; ctx.fillRect(ox + x * cs, oy + y * cs, cs, cs); } }
}

// ---------- color palette ----------
function ColorPanel(s, doc, used) {
  const allowed = allowedColorIds(s.colorLimit);
  let list = COLORS;
  if (s.paletteTab === "used") list = list.filter(c => used.has(c.id));
  else list = list.filter(c => allowed.has(c.id));
  if (s.paletteSearch) { const q = s.paletteSearch.toLowerCase(); list = list.filter(c => c.id.toLowerCase().includes(q) || c.hex.toLowerCase().includes(q)); }
  if (s.paletteSort === "count") list = [...list].sort((a, b) => (used.get(b.id) || 0) - (used.get(a.id) || 0) || a.id.localeCompare(b.id, undefined, { numeric: true }));
  else list = [...list].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  const cur = COLOR_MAP.get(s.colorId);
  const sim = cur ? similarColors(cur.id, 8, allowed) : [];
  return h("aside", { class: "side" + (s.colorPanelOpen ? " open" : "") },
    h("div", { class: "cur" },
      h("div", { class: "box", style: `background:${cur ? cur.hex : "#000"}` }),
      h("div", { class: "info" },
        h("div", { class: "id" }, cur ? cur.id : "—"),
        h("div", { class: "hex" }, cur ? cur.hex : ""),
        h("div", { class: "sim" }, sim.map(c => h("button", { key: c.id, title: c.id, style: `background:${c.hex}`, onClick: () => storeRef.set(st => A.setColor(st, c.id)) }))),
      ),
    ),
    h("div", { class: "pane", style: "flex:1" },
      h("div", { class: "pane-h" },
        h("div", { class: "seg", style: "flex:1" },
          h("button", { class: s.paletteTab === "all" ? "on" : "", onClick: () => storeRef.set(st => A.setPaletteTab(st, "all")) }, "全部"),
          h("button", { class: s.paletteTab === "used" ? "on" : "", onClick: () => storeRef.set(st => A.setPaletteTab(st, "used")) }, "已用 " + used.size),
        ),
        h("button", { class: "icon-btn" + (s.paletteSort === "count" ? " on" : ""), title: "按用量排序", onClick: () => storeRef.set(st => A.setPaletteSort(st, st.paletteSort === "count" ? "id" : "count")) }, icon("sort", 15)),
      ),
      h("div", { class: "pane-b" },
        h("div", { class: "opt" },
          h("input", { type: "search", placeholder: "搜索色号 / 色值", value: s.paletteSearch, onInput: e => storeRef.set(st => A.setPaletteSearch(st, e.target.value)) }),
        ),
        h("div", { class: "opt" },
          h("label", null, "色卡"), h("select", { value: s.colorLimit, onChange: e => storeRef.set(st => A.setColorLimit(st, e.target.value)) }, ["24", "48", "72", "96", "120", "144", "221", "280"].map(n => h("option", { key: n, value: n }, n === "221" ? "全色卡 221" : n === "280" ? "全色卡 + 扩展 280" : `${n} 色`))),
        ),
        list.length ? h("div", { class: "swatches" }, list.map(c => Swatch(s, c, used))) : h("div", { class: "empty" }, "没有匹配的颜色"),
      ),
    ),
  );
}
function Swatch(s, c, used) {
  const n = used.get(c.id) || 0, lum = (c.rgb.r * 299 + c.rgb.g * 587 + c.rgb.b * 114) / 1000;
  return h("button", { key: c.id, class: "sw" + (s.colorId === c.id ? " on" : ""), style: `background:${c.hex}`, title: `${c.id} ${c.hex}${n ? ` · ${n} 颗` : ""}`, onClick: () => storeRef.set(st => A.setColor(st, c.id)) },
    h("span", { style: `color:${lum > 140 ? "#000" : "#fff"}` }, c.id), n ? h("i", { class: "cnt" }, n) : null);
}

// ---------- assembly ----------
function AssemblyPanel(s, doc, used) {
  const prog = A.assemblyProgress(s);
  const ids = [...used.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const doneTotal = [...prog.values()].reduce((a, e) => a + e.done, 0), total = [...used.values()].reduce((a, b) => a + b, 0);
  const pct = total ? Math.round(doneTotal / total * 100) : 0;
  const sel = s.assemblySelected;
  return h("aside", { class: "side" + (s.colorPanelOpen ? " open" : "") },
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

// ---------- status / overlays ----------
function StatusBar(s, doc, used) {
  const total = [...used.values()].reduce((a, b) => a + b, 0);
  return h("footer", { class: "status" },
    h("span", null, h("b", null, `${doc.width} × ${doc.height}`)),
    h("span", null, "已用 ", h("b", null, used.size), " 色 / ", h("b", null, total), " 颗"),
    s.selection ? h("span", null, "选区 ", h("b", null, s.selection.flat().filter(Boolean).length), " 格") : null,
    h("div", { class: "spacer" }),
    h("button", { class: "tbtn sm", onClick: () => storeRef.set(st => A.toggleLayerPanel(st)) }, "图层"),
    h("button", { class: "tbtn sm", onClick: () => storeRef.set(st => A.toggleColorPanel(st)) }, s.mode === "assembly" ? "进度" : "色卡"),
    h("button", { class: "tbtn sm", onClick: () => storeRef.set(st => A.openDialog(st, { type: "shortcuts" })) }, "快捷键"),
    h("span", { class: "kbd" }, "Ctrl"), " + ", h("span", { class: "kbd" }, "Z"), " 撤销",
  );
}
function Toast(t) {
  return h("div", { key: t.id, class: "toast " + (t.kind || "info"), onClick: () => storeRef.set(A.clearToast), ref: el => { if (el && !el._t) { el._t = setTimeout(() => { el._t = null; storeRef.set(A.clearToast); }, 2500); } } }, t.msg);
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
  return h("div", { class: "overlay", style: "background:transparent", onClick: () => storeRef.set(st => ({ ...st, contextMenu: null })) },
    h("div", { class: "ctx", style: `left:${m.x}px;top:${m.y}px`, onClick: e => e.stopPropagation() },
      m.items.map((it, i) => it.sep ? h("div", { key: "s" + i, class: "sep" }) : h("button", { key: i, disabled: it.disabled, onClick: () => { storeRef.set(st => ({ ...st, contextMenu: null })); storeRef.set(it.act); } }, it.label)),
    ),
  );
}
function Dialog(s) {
  const d = s.dialog, close = () => storeRef.set(A.closeDialog);
  const body = d.type === "export" ? ExportDialog(s) : d.type === "import" ? ImportDialog(s) : d.type === "crop" ? CropDialog(s) : d.type === "resize" ? ResizeDialog(s) : d.type === "new" ? NewDialog(s) : d.type === "shortcuts" ? ShortcutsDialog(s) : RenameDialog(s, d);
  return h("div", { class: "overlay", onClick: close }, h("div", { class: "dlg" + (d.type === "export" || d.type === "import" ? " wide" : ""), onClick: e => e.stopPropagation() }, body));
}

function RenameDialog(s, d) {
  let name = d.name;
  return h("div", { style: "display:contents" },
    h("div", { class: "dlg-h" }, "重命名图层", h("div", { class: "spacer" }), h("button", { class: "icon-btn", onClick: () => storeRef.set(A.closeDialog) }, icon("x", 16))),
    h("div", { class: "dlg-b" }, h("input", { type: "text", value: name, autoFocus: true, onInput: e => { name = e.target.value; }, onKeyDown: e => { if (e.key === "Enter") { storeRef.set(st => A.renameLayer(st, d.id, name)); storeRef.set(A.closeDialog); } } })),
    h("div", { class: "dlg-f" }, h("button", { class: "tbtn", onClick: () => storeRef.set(A.closeDialog) }, "取消"), h("button", { class: "tbtn primary", onClick: () => { storeRef.set(st => A.renameLayer(st, d.id, name)); storeRef.set(A.closeDialog); } }, "确定")),
  );
}

function saveProject(s) {
  downloadText(JSON.stringify(D.documentToJson(s.history.present)), `mard-pattern-${s.history.present.width}x${s.history.present.height}.json`);
}
