// Entry: wire store → view, keyboard shortcuts, autosave
import { createStore, render } from "./ui.js";
import * as A from "./state.js";
import { App, } from "./app.js";
import { storeRef } from "./shared.js";
import { downloadText } from "./shared.js";
import { gridToPngBlob } from "./colors.js";
import { downloadBlob } from "./exporter.js";
import * as D from "./doc.js";
import { ensureLogin, getBeanPalettes } from "./api.js";

const store = createStore(A.createAppState());
storeRef.get = store.get; storeRef.set = store.set; storeRef.subscribe = store.subscribe;

// 登录 + 色号卡（公开接口，失败则离线模式）
ensureLogin().then(u => { if (u) store.set(st => A.setApiUser(st, u)); }).catch(() => {});
getBeanPalettes().then(list => store.set(st => A.setBeanPalettes(st, list))).catch(() => {});

// canvas API hookup: the canvas module publishes fitView etc.
store.subscribe(s => { A.persist(s); });

render(App, document.getElementById("root"));

// ---------- keyboard ----------
const TOOLS = { h: "hand", s: "select", i: "eyedropper", g: "fill", b: "pen", e: "eraser", r: "replace", d: "deleteColor" };
window.addEventListener("keydown", e => {
  const s = store.get();
  const tag = (e.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (mod && k === "z") { e.preventDefault(); store.set(e.shiftKey ? A.redo : A.undo); return; }
  if (mod && k === "y") { e.preventDefault(); store.set(A.redo); return; }
  if (mod && k === "s") { e.preventDefault(); saveJson(D.documentToJson(s.history.present), `mard-pattern-${s.history.present.width}x${s.history.present.height}.json`); store.set(st => A.toast(st, "工程已保存", "ok")); return; }
  if (mod && k === "a") { e.preventDefault(); store.set(A.selectAll); return; }
  if (mod && k === "d") { e.preventDefault(); store.set(A.clearSelection); return; }
  if (mod && k === "i" && e.shiftKey) { e.preventDefault(); store.set(A.invertSelection); return; }
  if (mod && k === "c") { store.set(st => A.copySelection(st, false)); return; }
  if (mod && k === "x") { store.set(st => A.copySelection(st, true)); return; }
  if (mod && k === "v") { const c = s.hoverCell || { x: 0, y: 0 }; if (s.clipboard) store.set(st => A.pasteClipboard(st, c.x, c.y)); return; }
  if (k === "delete" || k === "backspace") { if (s.selection) { e.preventDefault(); store.set(A.deleteSelection); } return; }
  if (k === "escape") { if (s.dialog) store.set(A.closeDialog); else if (s.contextMenu) store.set(st => ({ ...st, contextMenu: null })); else if (s.confirm) store.set(st => A.answerConfirm(st, false)); else store.set(A.clearSelection); return; }
  if (e.key === "+" || e.key === "=") { storeRef.api?.zoomAt(...center(), 1.25); return; }
  if (e.key === "-") { storeRef.api?.zoomAt(...center(), 1 / 1.25); return; }
  if (s.selection && ["arrowleft", "arrowright", "arrowup", "arrowdown"].includes(k)) {
    e.preventDefault();
    const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    store.set(st => A.moveSelectionBy(st, d[0], d[1])); return;
  }
  if (!mod && TOOLS[k]) { store.set(st => A.setTool(st, TOOLS[k])); return; }
  if (k === "f") { storeRef.api?.fitView(); }
});
function center() { const r = document.getElementById("board").getBoundingClientRect(); return [r.width / 2, r.height / 2]; }
function saveJson(obj, name) { downloadText(JSON.stringify(obj), name); }
