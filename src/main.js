// Entry: wire store → view, keyboard shortcuts, autosave
import { createStore, render } from "./ui.js";
import { App } from "./app.js";
import * as A from "./state.js";
import { storeRef, downloadText, keys } from "./shared.js";
import { applyServerColors } from "./colors.js";
import * as D from "./doc.js";
import { ensureLogin, getBeanPalettes, getPaletteColors } from "./api.js";

const store = createStore(A.createAppState());
storeRef.get = store.get; storeRef.set = store.set; storeRef.subscribe = store.subscribe;

// 登录 + 色号卡（公开接口，失败则离线模式）
ensureLogin().then(u => { if (u) store.set(st => A.setApiUser(st, u)); }).catch(() => {});
getBeanPalettes().then(async list => {
  store.set(st => A.setBeanPalettes(st, list));
  try {
    const full = await Promise.all(list.map(async p => ({ ...p, colors: await getPaletteColors(p.key) })));
    applyServerColors(full);
    store.set(st => ({ ...st }));
  } catch (e) {}
}).catch(() => {});

// 自动保存：仅当文档或视图选项变化时落盘（悬停/缩放/toast 不触发）
let lastDoc = null, lastPrefs = null, saveWarned = false;
store.subscribe(s => {
  const doc = s.history.present;
  const prefs = [s.showGrid, s.gridMinor, s.showRulers, s.showNumbers].join("|");
  if (doc === lastDoc && prefs === lastPrefs) return;
  lastDoc = doc; lastPrefs = prefs;
  const ok = A.persist(s);
  if (!ok && !saveWarned) { saveWarned = true; store.set(st => A.toast(st, "本地存储已满，自动保存已停止（请导出工程备份）", "warn")); }
});

render(App, document.getElementById("root"));

// ---------- keyboard ----------
const TOOLS = { v: "hand", m: "select", b: "pen", i: "eyedropper", h: "replace", e: "eraser", d: "deleteColor" };
const closeTop = s => s.dialog ? A.closeDialog(s) : s.userMenu ? { ...s, userMenu: false } : s.contextMenu ? { ...s, contextMenu: null } : s.confirm ? A.answerConfirm(s, false) : s.colorGrid ? A.closeColorGrid(s) : s.shapeDraft ? A.cancelShape(s) : s.selection ? A.clearSelection(s) : s.focus ? A.toggleFocus(s) : A.setTool(s, "hand");
window.addEventListener("keydown", e => {
  if (e.key === " " ) { if (!keys.space) storeRef.set(st => ({ ...st })); keys.space = true; if (!(e.target.tagName || "").match(/INPUT|TEXTAREA|SELECT|BUTTON/)) e.preventDefault(); return; }
  if (e.key === "Alt") { keys.alt = true; if (s0().tool === "select") e.preventDefault(); return; }
  const s = store.get();
  const tag = (e.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (mod && k === "z") { e.preventDefault(); store.set(e.shiftKey ? A.redo : A.undo); return; }
  if (mod && k === "y") { e.preventDefault(); store.set(A.redo); return; }
  if (mod && k === "s") { e.preventDefault(); saveJson(D.documentToJson(s.history.present), `美旗星拼豆-${s.history.present.width}x${s.history.present.height}.json`); store.set(st => A.toast(st, "工程已保存", "ok")); return; }
  if (mod && k === "a") { e.preventDefault(); store.set(A.selectAll); return; }
  if (mod && k === "d") { e.preventDefault(); store.set(A.clearSelection); return; }
  if (mod && k === "i" && e.shiftKey) { e.preventDefault(); store.set(A.invertSelection); return; }
  if (mod && k === "c") { store.set(st => A.copySelection(st, false)); return; }
  if (mod && k === "x") { store.set(st => A.copySelection(st, true)); return; }
  if (mod && k === "v") { const c = s.hoverCell || { x: 0, y: 0 }; if (s.clipboard) store.set(st => A.pasteClipboard(st, c.x, c.y)); return; }
  if (k === "delete" || k === "backspace") { if (s.selection) { e.preventDefault(); store.set(A.deleteSelection); } return; }
  if (k === "escape") { e.preventDefault(); store.set(closeTop); return; }
  if (k === "enter" && s.shapeDraft) { e.preventDefault(); store.set(A.commitShape); return; }
  if (e.key === "+" || e.key === "=") { storeRef.api?.zoomAt(...center(), 1.25); return; }
  if (e.key === "-") { storeRef.api?.zoomAt(...center(), 1 / 1.25); return; }
  if (s.selection && ["arrowleft", "arrowright", "arrowup", "arrowdown"].includes(k)) {
    e.preventDefault();
    const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    store.set(st => A.moveSelectionBy(st, d[0], d[1])); return;
  }
  if (mod) return;
  if (TOOLS[k]) { store.set(st => A.setTool(st, TOOLS[k])); return; }
  if (k === "g") { store.set(A.cycleGrid); return; }
  if (k === "r") { store.set(A.toggleShowRulers); return; }
  if (k === "a") { store.set(A.toggleShowNumbers); return; }
  if (k === "f") { if (e.shiftKey) storeRef.api?.fitView(); else store.set(A.toggleFocus); return; }
  if (k === "o") { store.set(A.toggleSourceView); return; }
});
window.addEventListener("keyup", e => {
  if (e.key === " ") { keys.space = false; storeRef.set(st => ({ ...st })); }
  if (e.key === "Alt") { keys.alt = false; e.preventDefault(); storeRef.set(st => ({ ...st })); }
});
window.addEventListener("blur", () => { keys.space = keys.alt = false; });
const s0 = () => store.get();
function center() { const r = document.getElementById("board").getBoundingClientRect(); return [r.width / 2, r.height / 2]; }
function saveJson(obj, name) { downloadText(JSON.stringify(obj), name); }
