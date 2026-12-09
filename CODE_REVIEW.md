# 代码审查报告（pixto 未提交变更集）

- 审查对象：工作区未提交改动（HEAD `1e2f422`，`git diff` 709+/188-）+ `src/*` 全文
- 审查方式：源码逐行 + Chromium/Playwright 实跑探针（临时脚本已删除）
- 审查日期：2026-12-06

## 总体结论

- 结论：**PASS_WITH_RISK**
- 一句话理由：功能面完整、无安全级缺陷，但存在 1 个可复现的“打开工程后画布冻结 + 自动保存静默失效”（数据丢失），以及 localStorage 写入风暴、顶栏在 ≤1280px 溢出导致「导出」点不到等 P1。
- 建议人工重点复核：`documentFromJson` 的校验缺失（问题 1）、每个 render 都全量写 localStorage（问题 2）、1280 以下顶栏布局（问题 3）。

## 问题列表

### 问题 1

- 严重程度：P0
- 文件：`src/doc.js:120-135`（v2 分支校验）、`src/doc.js:108`（`parseGridRows`）、`src/state.js:11`（`saveLS`）
- 行号/代码片段：

```
src/doc.js:123  if (json.version === VERSION && Array.isArray(json.layers)) {
src/doc.js:108  function parseGridRows(rows, lookup) { ... return rows.map(r => Array.isArray(r) ? r.map(...) : []); }
src/state.js:42  export function persist(s) { saveLS(LS_KEY, D.documentToJson(docOf(s))); ... }
src/state.js:11  function saveLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
```

校验只要求 `width/height > 0` 与 `Array.isArray(json.layers)`；图层 `grid` 的行数/列数、`layers` 是否为空、行是否是数组，全部不校验。

- 问题描述：`documentFromJson` 接受“声明尺寸 ≠ 网格尺寸”的 v2 工程；随后 `draw()` 用 `l.grid[y][x]` 索引越界，`D.flatten` 在 `persist` 里同样越界，异常被 `saveLS` 的 `catch {}` 吞掉。
- 证据：把 `{"version":2,"width":20,"height":20,"layers":[{"grid":[10 行]}]}` 用「打开」导入，Playwright 实测：无 toast / 无错误提示，`pageerror: Cannot read properties of undefined (reading '0')` 反复触发，`canvasStillUpdates=false`（画布永久不刷新），且 `localStorage["pixto.doc"]` 仍是导入前的 52×52 文档 → 之后所有编辑都不会被保存。
- 触发条件：打开任何手改/旧版本/其他工具生成、图层网格与 `width/height` 不一致的 `.json`（`src/app.js:50-53` 只 catch 解析期异常，此处解析期不抛）。
- 后果：画布冻结（用户以为卡死 → 刷新），刷新后回到导入前文档，期间的编辑全部丢失。
- 修复代码（`src/doc.js`）：

```js
function parseGridRows(rows, lookup) {
  if (!Array.isArray(rows)) throw new Error("工程文件损坏：图层数据不是数组");
  return rows.map(r => Array.isArray(r) ? r.map(v => (v == null ? null : lookup(String(v)))) : []);
}
// documentFromJson 的 v2 分支内、校验 width/height 之后加：
if (!json.layers.length) throw new Error("工程文件损坏：没有图层");
for (const l of json.layers) {
  if (!Array.isArray(l.grid) || l.grid.length !== json.height ||
      l.grid.some(r => !Array.isArray(r) || r.length !== json.width))
    throw new Error(`工程文件损坏：图层「${l.name || l.id}」网格为 ${l.grid?.length}×${l.grid?.[0]?.length}，与图纸 ${json.width}×${json.height} 不符`);
}
```

`src/app.js:52` 已有 `catch (e) { ... toast("打开失败：" + e.message) }`，抛错即会显示给用户。

- 验证方式：导入上述畸形 JSON → 应弹出“打开失败：工程文件损坏…”，画布保持原文档且可继续绘制；`node test.js` 仍 ALL PASS。

### 问题 2

- 严重程度：P1
- 文件：`src/main.js:27`、`src/state.js:42`、`src/ui.js:99-104`
- 行号/代码片段：`main.js:27 store.subscribe(s => { A.persist(s); });` + `state.js:42 persist(s){ saveLS(LS_KEY, D.documentToJson(docOf(s))); saveLS(LS_PREFS, {...}) }`
- 问题描述：`persist` 挂在 store 订阅上，而 render 由**任何**状态变化触发（悬停格、缩放、平移、hover 菜单、toast、选区拖拽）。`documentToJson` 同时写入 `layers[].grid` 与 `flatten(doc).grid` + 280 色 `palette`，一次序列化即整份文档，且 `localStorage.setItem` 是同步 API。
- 证据：实测（52×52 单层文档，`pixto.doc` = 21,154 字符）在画布上做 26 次**无按键**的 pointermove：`setItem` 调用 22 次、累计写入 233,497 字符。换成 104×104×4 层文档，单次序列化约 92KB（实测 2 次调用 183,894 字符）。
- 触发条件：鼠标在画布上移动即触发；104×104 图纸下每次移动一次全量 `JSON.stringify` + 同步磁盘写。
- 后果：60Hz 悬停 ≈ 5MB/s 同步写 + 每帧 3-8ms 的 stringify，直接挤占 rAF 预算 → 大图纸拖拽/悬停掉帧；配额满时静默失败（见问题 10）。
- 修复代码（`src/main.js`，替换第 27 行）：

```js
let lastDoc = null, lastPrefs = "", saveT = 0;
store.subscribe(s => {
  const prefs = [s.showGrid, s.showRulers, s.showNumbers, s.hoverMenus].join();
  if (s.history.present === lastDoc && prefs === lastPrefs) return; // 悬停/缩放/toast 不落盘
  lastDoc = s.history.present; lastPrefs = prefs;
  clearTimeout(saveT);
  saveT = setTimeout(() => A.persist(store.get()), 300); // 合并连续编辑
});
```

- 验证方式：重跑上面的 26 次 pointermove → `setItem` 调用 0 次；画 3 珠后停止 300ms → 1 次；刷新后文档仍在。

### 问题 3

- 严重程度：P1
- 文件：`src/style.css:17`（`.topbar`）、`src/app.js:28-45`（15 个按钮 + 状态区）
- 行号/代码片段：`.topbar{display:flex;align-items:center;gap:6px;padding:0 10px}`（无 `overflow`、无 `min-width:0`、无换行），本 diff 又把「图层/视图」等改成带文字的 `.tbtn`。
- 问题描述：顶栏内容固定宽 1346px，视口 <1346 时按钮被裁掉，而 `documentElement` 没有横向滚动（`.topbar` 内容溢出但不产生滚动条），溢出部分既不可见也不可点。
- 证据：实测 `.topbar.scrollWidth / clientWidth`：1400 → 1400/1400（正常）；1280 → **1346/1280**；1152 → 1346/1152；1024 → 1346/1024；901 → 1346/901；`documentElement.scrollWidth` 始终等于视口宽（无滚动条），末尾「适应窗口」right=1346、「导出」在其左侧同处视口外。
- 触发条件：窗口宽 ≤1280（1280×800、1366×768 缩放 125%、iPad 横屏等常见场景）。
- 后果：核心功能「导出」（以及适应窗口、视图菜单）在鼠标/触屏上不可达；用户只能盲按快捷键或改窗口。
- 修复代码（`src/style.css`，加在 `.topbar` 规则后）：

```css
@media (max-width:1360px) {
  .topbar .tbtn > span { display: none; }   /* 只留图标，约 700px 宽 */
  .topbar { gap: 2px; }
}
```

（不要用 `overflow-x:auto`：`.topbar` 需要 `overflow:visible` 才能让 dropdown 溢出显示。）

- 验证方式：1280×800 下 `document.querySelector('.topbar').scrollWidth` ≤ `clientWidth`，导出按钮 `right < innerWidth` 且可点击。

### 问题 4

- 严重程度：P1
- 文件：`src/state.js:194-201`（`copySelection`）、`src/state.js:187-191`（`selectionBounds` 返回 null）
- 行号/代码片段：

```
src/state.js:191  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
src/state.js:198  const clip = { w: b.w, h: b.h, cells: ... };
```

- 问题描述：全 false 掩码（一个珠子都没选中）时 `selectionBounds` 返回 `null`，`copySelection` 未判空直接取 `b.w`。产生全 false 选区的路径至少三条：`invertSelection`（`state.js:174`，全选后反选）、`selectRect` 拖出画布（`state.js:168`）、`pasteClipboard` 粘贴内容全部落在画布外（`state.js:213`）。`Ctrl+X` 走同一函数。
- 证据：实测 全选 `Ctrl+A` → 反选 `Ctrl+Shift+I`，状态栏显示「选区 0 格」，按 `Ctrl+C` → `pageerror: Cannot read properties of null (reading 'w')`（`state.js:198`），剪贴板未被写入，无任何用户提示。
- 触发条件：选区为空时按 Ctrl+C / Ctrl+X（上列三条路径都能制造空选区，且状态栏仍显示“选区”）。
- 后果：复制类操作全部失效且每次报错；`Ctrl+X` 时若后续逻辑依赖剪贴板会进一步出错。
- 修复代码（`src/state.js:194` 起）：

```js
export function copySelection(s, cut = false) {
  const sel = s.selection;
  if (!sel || !sel.some(r => r.some(Boolean))) return s;      // 空选区：不动作
  const b = selectionBounds(sel);
  if (!b) return s;
  // ...原逻辑不变...
}
```

- 验证方式：空选区下按 Ctrl+C / Ctrl+X，控制台无 pageerror，`pixto.clip` 不被写入；有选区时复制/剪切行为与 `node test.js`（第 9 项）一致。

### 问题 5

- 严重程度：P1
- 文件：`src/dialogs.js:128-137`（AI 分支）、对照 `src/dialogs.js:144-146`（本地分支有校验）
- 行号/代码片段：

```
src/dialogs.js:134  setOpt(st => A.setTaskUuid(A.importGrid(A.closeDialog(st), grid, grid[0]?.length || 0, grid.length), task.uuid));
src/dialogs.js:146  if (w > 200 || h > 200) throw new Error(`结果尺寸 ${w}×${h} 超过 200 格上限...`);
```

- 问题描述：AI 分支把服务端返回的 `grid` 直接导入，既没有 `w > 200 || h > 200` 上限，也没有 `!w || !h` 判空（本地分支两者都有）。网格面积决定渲染成本、缩略图成本与 localStorage 体积，是无上限的外部输入。
- 证据：代码如上，AI 分支（128-137）与本地分支（144-146）校验明显不对等；空 `grid[0]` 时 `w=0` 而 `h>0`，`documentFromJson`/`flatten`/`draw` 都按 `width=0` 生成空文档。
- 触发条件：服务端返回大尺寸图（例如 1024×1024）或空结果。
- 后果：超大文档导致 page 无响应、`persist` 序列化超配额 → 触发问题 10 的静默保存失败；空结果则把当前图纸替换为空壳（历史被 `importGrid` 重置）。
- 修复代码（`src/dialogs.js:130` 后）：

```js
const gh = grid.length, gw = grid[0]?.length || 0;
if (!gw || !gh) throw new Error("AI 结果为空，请重试");
if (gw > 200 || gh > 200) throw new Error(`AI 图纸 ${gw}×${gh} 超过 200 格上限，请重新生成更小的图纸`);
```

并在 `src/dialogs.js:132` 的 `if (apply)` 内改用 `A.importGrid(..., grid, gw, gh)`、toast 用 `gw/gh`。

- 验证方式：把 `generateAi` 的返回 mock 成 400×400 与 `[[]]`，分别应得到错误提示且原文档不变。

### 问题 6

- 严重程度：P2
- 文件：`src/app.js:81-91`（`MenuDrop`）、`src/style.css` 的 `.menu .dropdown{top:calc(100% + 6px)}`、`src/state.js:96-103`（`menuHover`）
- 行号/代码片段：

```
src/app.js:84  onMouseEnter: () => storeRef.set(st => A.menuHover(st, name, true)),
src/app.js:85  onMouseLeave: () => storeRef.set(st => A.menuHover(st, name, false)),
src/state.js:101  if (s[pinK]) return s;   // 只有“钉住”的菜单才忽略 mouseleave
```

- 问题描述：`mouseleave` 绑在 `.menu` 上，而 `.dropdown` 与按钮之间有 6px 空档、且 dropdown 是绝对定位在 `.menu` 盒子之外。指针穿过这 6px 空档时已离开 `.menu` 的命中区域 → 悬停打开的菜单立即关闭，永远进不了下拉框。默认 `hoverMenus: true`（`state.js:27`），因此默认状态下图层/视图菜单只能先“点击钉住”。
- 证据：实测（Chromium）：悬停「图层」→ 菜单打开；把指针移入 `.dropdown` 后 `menuStillOpenAfterMoveInto = false`。
- 触发条件：默认配置下用鼠标悬停展开顶栏菜单，然后移向菜单内容。
- 后果：「悬停展开菜单」这一新功能实际不可用，用户必须点一下按钮（且要再点一次才能关闭），与设置项语义相反。
- 修复代码（`src/style.css` 的 `.menu .dropdown` 规则）：

```css
.menu .dropdown{ top:100%; border-top:6px solid transparent; background-clip:padding-box; }
```

边框区域属于元素命中范围且是 `.menu` 的后代，指针穿过时不再触发 `mouseleave`。

- 验证方式：悬停打开菜单后把指针移入下拉框，`.menu.open` 仍在；能点击图层行与「显示标尺」开关。

### 问题 7

- 严重程度：P2
- 文件：`src/app.js:345-352`（`RenameDialog`）
- 行号/代码片段：

```
src/app.js:346  let name = d.name;
src/app.js:349  h("input", { type:"text", value:name, autoFocus:true, onInput: e => { name = e.target.value; }, ... })
src/app.js:350  h("button", { class:"tbtn primary", onClick: () => { storeRef.set(st => A.renameLayer(st, d.id, name)); ... } }, "确定")
```

- 问题描述：草稿 `name` 是渲染函数的局部变量，只在当前这次渲染内有效；任何一次重渲染都会把 `name` 重置回 `d.name`。而输入框本身的 `value` prop 前后相同（`ui.js` 按 `nv !== pv` 比较，两个都是 `d.name`），所以**输入框仍显示用户新输入的文字**，但「确定」用的是旧名。
- 证据：代码即证据（局部变量 + 渲染期重算）；重渲染来源日常可达：`src/app.js:315` 的 toast 2.5s 定时器、悬停格变化、工具快捷键（`src/main.js` 的 keydown → store.set）。
- 触发条件：在重命名输入框内打字，期间发生任意重渲染（最常见：前一条 toast 到时自动消失），随后点「确定」。
- 后果：图层名静默未改（界面显示新名、实际保存旧名），用户反复操作仍失败。
- 修复代码（`src/app.js:345`）：

```js
function RenameDialog(s, d) {
  const name = d.name ?? "";
  const set = v => storeRef.set(st => ({ ...st, dialog: { ...st.dialog, name: v } }));
  const done = () => { storeRef.set(st => A.renameLayer(st, d.id, st.dialog.name ?? d.name)); storeRef.set(A.closeDialog); };
  return h("div", { style: "display:contents" },
    h("div", { class: "dlg-h" }, "重命名图层", h("div", { class: "spacer" }), h("button", { class: "icon-btn", onClick: () => storeRef.set(A.closeDialog) }, icon("x", 16))),
    h("div", { class: "dlg-b" }, h("input", { type: "text", value: name, autoFocus: true, onInput: e => set(e.target.value), onKeyDown: e => { if (e.key === "Enter") done(); } })),
    h("div", { class: "dlg-f" }, h("button", { class: "tbtn", onClick: () => storeRef.set(A.closeDialog) }, "取消"), h("button", { class: "tbtn primary", onClick: done }, "确定")),
  );
}
```

- 验证方式：输入新名 → 触发 toast 计时器/悬停 → 点确定 → `JSON.parse(localStorage["pixto.doc"]).layers[0].name` 为新名。

### 问题 8

- 严重程度：P2
- 文件：`src/dialogs.js:242-248, 258-259`、`src/ui.js:99-104`
- 行号/代码片段：

```
src/dialogs.js:242  let rz = { w: 0, h: 0 };
src/dialogs.js:245  if (!rz.w) rz = { w: doc.width, h: doc.height };
src/dialogs.js:247  const setW = v => { rz = { w: v, h: clamp(Math.round(v / ratio), 1, 200) }; setOpt(st => st); };
src/ui.js:101      if (next === state) return;      // setOpt(st=>st) 是空操作，不重渲染
src/dialogs.js:258  Foot(h("button", { ... onClick: () => { rz = { w:0, h:0 }; close(); } }, "取消"), ...)
```

- 问题描述：`setOpt(st => st)` 返回同一对象，`ui.js:101` 直接 return，对话框不重渲染，所以“改宽→高度联动”完全不生效；同时 `rz` 是模块级变量，只在「取消/完成」按钮里重置，Esc 或点遮罩关闭（`src/app.js:342` `onClick: close`）不重置，下次打开沿用上次未确认的宽高。
- 证据：代码如上；实测打开「尺寸」对话框时两个输入框均为 `52 / 52`。
- 触发条件：(a) 在尺寸框里改宽度；(b) 改完点 Esc 关闭再重新打开。
- 后果：(a) 高度不跟着变，用户以为保持了比例，实际按不比例尺寸重建图纸；(b) 上次取消的值残留并被应用，而 `resizeDoc` 会重置撤销历史（`dialogs.js:256` 的提示语已声明），尺寸错误不可撤销。
- 修复代码（`src/dialogs.js`，删除模块级 `rz`）：

```js
export function ResizeDialog(s) {
  const doc = s.history.present;
  const ratio = doc.width / doc.height;
  const w = s.dialog.w ?? doc.width, h = s.dialog.h ?? doc.height;
  const setW = v => setOpt(st => ({ ...st, dialog: { ...st.dialog, w: v, h: clamp(Math.round(v / ratio), 1, 200) } }));
  const setH = v => setOpt(st => ({ ...st, dialog: { ...st.dialog, h: v, w: clamp(Math.round(v * ratio), 1, 200) } }));
  return h("div", { style: "display:contents" },
    Head("调整图纸尺寸"),
    h("div", { class: "dlg-b" },
      h("div", { class: "grid2" },
        Field("宽度（格）", h("input", { type: "number", min: 1, max: 200, value: w, onInput: e => setW(clamp(+e.target.value || 1, 1, 200)) })),
        Field("高度（格）", h("input", { type: "number", min: 1, max: 200, value: h, onInput: e => setH(clamp(+e.target.value || 1, 1, 200)) })),
      ),
      h("div", { class: "note" }, "已有内容居中保留，新增区域为空。此操作会重置撤销历史。"),
    ),
    Foot(h("button", { class: "tbtn", onClick: close }, "取消"),
         h("button", { class: "tbtn primary", onClick: () => setOpt(st => A.resizeDoc(A.closeDialog(st), w, h)) }, "完成")),
  );
}
```

- 验证方式：改宽为 40 → 高度自动变 40；Esc 关闭再打开 → 显示当前文档尺寸 52/52。

### 问题 9

- 严重程度：P2
- 文件：`src/state.js:222-236`（`moveSelectionBy`）
- 行号/代码片段：先 `s.selection.forEach(... g[y][x] = null)` 清空原位置，再 `if (ny >= 0 && ny < g.length && nx >= 0 && nx < g[0].length) g[ny][nx] = ...` 写新位置。
- 问题描述：移动是“先清后写”，落点越界时该珠子直接被丢弃（无提示、无边界夹取）。
- 证据：代码即证据；`main.js` 方向键直接调用 `moveSelectionBy(s, ±1, 0)`，选区贴边时连按方向键即触发。
- 触发条件：选区贴边后继续按方向键（或拖动到边界外）。
- 后果：珠子永久消失，用户只能靠 Ctrl+Z 猜回；`setColorLimit` 之类的批量操作会让这种“消失”难以发现。
- 修复代码：

```js
export function moveSelectionBy(s, dx, dy) {
  if (!s.selection) return s;
  const b = selectionBounds(s.selection);
  if (!b) return s;
  const d = s.history.present;
  const cx = Math.max(-b.x, Math.min(dx, d.width - (b.x + b.w)));   // 夹取到画布内
  const cy = Math.max(-b.y, Math.min(dy, d.height - (b.y + b.h)));
  if (!cx && !cy) return s;
  // ...原逻辑用 cx/cy 代替 dx/dy，并替换 selection...
}
```

- 验证方式：全选贴边后连按 →，珠数不变、选区不再外移（可在状态栏「选区 N 格 / 总计 M 颗」确认）。

### 问题 10

- 严重程度：P2
- 文件：`src/state.js:11-12`
- 行号/代码片段：`function saveLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }`
- 问题描述：配额超限、序列化失败、隐私模式限制全部静默丢弃，无日志、无 UI 提示、无返回值供调用方判断。
- 证据：`catch {}` 空语句；实测（问题 1 场景）`setItem` 一直在失败，界面毫无提示，用户继续编辑。
- 触发条件：图纸足够大（104×104×4 层约 92KB/次，配额 ~5MB，但 `documentToJson` 同时写 `layers` 与 `flatten`，3000 格 8 层可轻易到数 MB）或浏览器禁用存储。
- 后果：用户以为“已自动保存”，刷新后回到旧版本 → 数据丢失，且无法察觉是哪一刻开始失败的。
- 修复代码：

```js
function saveLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { console.error("localStorage 写入失败", k, e); return false; } }
export function persist(s) {
  const ok = saveLS(LS_KEY, D.documentToJson(docOf(s)));
  saveLS(LS_PREFS, { showGrid: s.showGrid, showRulers: s.showRulers, showNumbers: s.showNumbers, hoverMenus: s.hoverMenus });
  if (!ok && !s.saveWarned) return { ...s, saveWarned: true }; // 由 main 处 toast 一次
  return s;
}
```

- 验证方式：DevTools 里先写满 `localStorage` 再编辑 → console 出现错误、界面弹出一次“浏览器存储已满，自动保存已停止，请先导出工程”的提示。

### 问题 11

- 严重程度：P2
- 文件：`src/state.js:309-321`（`assemblyProgress`）
- 行号/代码片段：`for (const key of s.assemblyDone) { ... const d = docOf(s); ... D.flatten(d)[y]?.[x] ... }`
- 问题描述：循环体内对每个已标记格重新 `D.flatten` 整份文档，复杂度 O(done × 格数 × 层数)；另外 `done` 只增不减，图纸缩小/删珠后 `doneTotal` 可能 > `total`，进度 >100%。
- 证据：代码即证据（`D.flatten(docOf(s))` 位于 `for (const key of s.assemblyDone)` 内部）。
- 触发条件：拼装模式下标记过几百格后每次点击；或标记后删除珠子/裁剪图纸。
- 后果：大图纸每次点击数百毫秒到数秒的主线程占用（配合问题 2 还会整份落盘）；进度条/文案出现 “120%”。
- 修复代码：

```js
export function assemblyProgress(s) {
  const flat = D.flatten(docOf(s));           // 循环外算一次
  const total = flat.reduce((n, row) => n + row.filter(Boolean).length, 0);
  let doneTotal = 0;
  for (const key of s.assemblyDone) {
    const [x, y] = key.split(",").map(Number);
    if (flat[y]?.[x]) doneTotal++;
  }
  const done = Math.min(doneTotal, total);
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}
```

- 验证方式：3000 格图纸标记 500 格后点击一次的耗时（Performance 面板）从 O(1500×3000) 降到 O(3000)；裁剪图纸后进度不超 100%。

### 问题 12

- 严重程度：P2
- 文件：`src/exporter.js:220, 229, 231`
- 行号/代码片段：

```
src/exporter.js:220  const rows = grid.length, cols = grid[0]?.length || 0, idx = new Map(); COLORS.forEach((c, i) => idx.set(c.id, i + 1));
src/exporter.js:229  vox.forEach(p => { ... v.setUint8(o++, p.ci); });
src/exporter.js:231  for (let i = 0; i < 256; i++) { if (i < COLORS.length) { ... } }
```

- 问题描述：颜色索引取“全色卡下标 + 1”，而 `.vox` 调色板固定 256 槽（`rgbaChunk = 12 + 256*4`），索引用 `setUint8` 写入。`applyServerColors`（`src/colors.js:44-60`）会把 `COLORS` 扩到 291 色，索引 ≥256 时被截断成 1..35，且调色板里根本没有对应表项。
- 证据：代码即证据（`i + 1` 与 256 槽 RGBA 表、单字节写入三者矛盾）。
- 触发条件：使用「291 色」色卡（`colorLimit` = mard291）画珠后导出 vox。
- 后果：导出的体素模型颜色错乱且无法察觉（MagicaVoxel 中显示为别的颜色），属于静默的数据错误。
- 修复代码（`src/exporter.js:220` 起，改为按实际用色建表）：

```js
const used = new Map();                       // 色号 → 槽位 1..255
for (const row of grid) for (const id of row) if (id && !used.has(id)) used.set(id, used.size + 1);
if (used.size > 255) throw new Error(`vox 调色板最多 255 色，当前图纸使用 ${used.size} 色`);
// 之后 p.ci 用 used.get(id)，调色板第 i 项用 COLOR_MAP.get(按 used 顺序的色号).rgb
```

注意 `doExport` 已有 try/catch，抛错会提示用户。

- 验证方式：291 色卡画 >255 色导出 → 明确报错；≤255 色导出后用 MagicaVoxel 打开颜色与原图一致。

### 问题 13

- 严重程度：P2
- 文件：`src/colors.js:44-60`（`applyServerColors`）、`src/app.js:237, 241, 266, 290`（把 `hex` 拼进内联 style）
- 行号/代码片段：

```
src/colors.js:44  export function applyServerColors(palettes) { ... ex.hex = ... ; COLORS.push({...}) ... }
src/app.js:237    h("div", { class: "box", style: `background:${cur ? cur.hex : "#000"}` }),
src/app.js:241    style: `background:${c.hex}`
```

- 问题描述：服务端返回的颜色值未经格式校验就写进 `ex.hex`，随后被直接拼进 `style` 字符串（inline style 解析）；同时 `COLORS.push` 只增不减。
- 证据：代码即证据（无 `^#[0-9a-f]{6}$` 之类校验）；`hexToRgb` 对非法值会产出 NaN 通道。
- 触发条件：后端返回非标准色值（如 `red`、`#fff`、空串，或含 `;` 的脏数据）。
- 后果：色块显示异常/`fillStyle` 与 `style` 静默失效；理论上可注入额外 CSS 声明（`red;background-image:url(//…)`）造成外部请求（非 XSS，但属于不可信输入直出到样式层）。
- 修复代码：

```js
const HEX6 = /^#[0-9a-f]{6}$/i;
// applyServerColors 内，写入前：
const hex = String(c.color || "").trim();
if (!HEX6.test(hex)) continue;          // 非法色值直接忽略，保留内置色
```

- 验证方式：mock 一份 `color:"red;background-image:url(//x)"` 的调色板 → 该色被跳过，界面与 `style` 不含注入片段。

### 问题 14

- 严重程度：P2
- 文件：`src/colors.js:165-172`（`oneToOne` 分支）、入口 `src/dialogs.js:143`
- 行号/代码片段：`for (let y=0; y<Math.min(H,height); y++) for (let x=0; x<Math.min(W,width); x++) { ... }`
- 问题描述：「像素 1:1」模式只在左上角 `min(图, 目标)` 范围内采样，图片比目标大时其余像素被静默丢弃；而对话框里的目标尺寸上限是 200。
- 证据：代码即证据（`Math.min` 截断、无提示、无比例缩放）。
- 触发条件：导入 1000×1000 照片并选择「像素 1:1」+ 默认/200 目标尺寸。
- 后果：导入结果只是原图左上角一小块，用户以为“整图 1:1”而实际内容缺失；且没有任何提示。
- 修复代码（`src/colors.js:165` 分支入口）：

```js
if (fit === "oneToOne") {
  if (W > width || H > height) throw new Error(`原图 ${W}×${H} 超过目标 ${width}×${height}；1:1 模式请把目标尺寸设为原图大小（上限 200），或改用“适配”模式`);
  // ...原采样逻辑...
}
```

- 验证方式：导入 300×300 图，目标 100×100 + 1:1 → 明确报错；目标 200×200 × 图片 200×200 → 完整导入。

### 问题 15

- 严重程度：P2
- 文件：`src/colors.js:130-158`（`kmeans`）、`src/colors.js:173-190`（4× 超采样逐像素最近色）、`src/colors.js:283-300`（`detectPixelGrid`）
- 行号/代码片段：`for (let it=0; it<50; it++)` + `if (!moved) break;`（130-158）；`bw = width*4, bh = height*4` 逐像素 `nearestColor`。
- 问题描述：导入/转换全流程是同步 CPU 计算，无 `requestIdleCallback`/Worker、无进度上报，最长路径 = 采样 100×100 → k 中心(最多 240) 迭代 + 200×200×16 个超采样像素 × 色卡池（最多 291 色）最近色查找。
- 证据：代码即证据（全同步、无分片）；`dialogs.js:125` 的 `importBusy` 只是 UI 标记，主线程被占时按钮动画也会停。
- 触发条件：导入高分辨率照片并使用「画像/照片」模式 + 200×200 目标 + 291 色卡。
- 后果：数秒到十余秒白屏（浏览器提示“页面无响应”），用户以为崩溃而关页面（未保存的编辑丢失，叠加问题 10）。
- 修复代码（最小改动，分批让出主线程）：

```js
// colors.js: 在超采样循环里让出主线程
for (let y = 0; y < bh; y++) {
  for (let x = 0; x < bw; x++) { /* ...原逻辑... */ }
  if ((y & 15) === 15) await new Promise(r => setTimeout(r, 0));
}
```

（`convertImage` 已是 `async`；如需彻底解决再迁移到 Worker，本次不引入。）

- 验证方式：200×200 画像模式导入 → 浏览器不再弹“页面无响应”，导入期间进度/按钮状态可见地推进。

### 问题 16

- 严重程度：P3
- 文件：`src/app.js:315`、`src/state.js:45-46`
- 行号/代码片段：`ref: el => { if (el && !el._t) { el._t = setTimeout(() => { el._t = null; storeRef.set(A.clearToast); }, 2500); } }` + `clearToast(s) { return s.toast ? { ...s, toast: null } : s; }`
- 问题描述：定时器回调用的是不带 id 的 `clearToast`，它无条件清空当前 toast。
- 证据：`toast()` 生成了 `id: (s.toast ? s.toast.id : 0) + 1`（`state.js:45`），但清理路径从不校验 id。
- 触发条件：toast A 显示后、A 到期前出现 toast B（导出成功、已删除全部颜色等连续操作）。
- 后果：B 只显示 A 剩余的时间（可能 <0.5s），用户错过错误/成功提示。
- 修复代码：

```js
// state.js
export function clearToast(s, id) { return s.toast && (id == null || s.toast.id === id) ? { ...s, toast: null } : s; }
// app.js:315
el._t = setTimeout(() => { el._t = null; storeRef.set(st => A.clearToast(st, t.id)); }, 2500);
```

- 验证方式：连续触发两条 toast，第二条完整显示 2.5s。

### 问题 17

- 严重程度：P3
- 文件：`src/app.js:329-333`
- 行号/代码片段：`if (!m.__at) m.__at = Date.now();`（渲染函数内），`const openedAt = m.__at;`
- 问题描述：在渲染函数中给状态对象 vnode/状态节点挂私有字段，属于渲染期副作用；判断用 `Date.now()` 而非事件时间戳。
- 证据：代码即证据（`ContextMenu(s)` 直接修改 `m.__at`）。
- 触发条件：右键菜单打开后，任何重渲染（悬停、toast）都会走这段逻辑。
- 后果：不造成即时故障，但状态对象被隐式改写、调试/测试时难以复现（若渲染被重复调用两次 `__at` 会保留第一次的值，防误触窗口被拉长）。
- 修复代码：在打开动作里记录（`state.js` 的 `openContextMenu`）：

```js
export function openContextMenu(s, x, y, at) { return { ...s, contextMenu: { x, y, at: at || Date.now() } }; }
// app.js ContextMenu: const openedAt = m.at;
```

- 验证方式：右键菜单打开后触发重渲染，350ms 内的点击仍被忽略、之后正常关闭。

### 问题 18

- 严重程度：P3
- 文件：`src/canvas.js:425-429`、`src/canvas.js:437`
- 行号/代码片段：`canvas.addEventListener("pointerdown", (e) => { onDown(e); applyCursor(); });` … `return () => { ... canvas.removeEventListener("pointerdown", onDown); ... }`
- 问题描述：注册的是匿名包装函数，清理时传的是原始函数 → 无法移除。
- 证据：代码即证据（425-429 与 437 的引用不是同一函数对象）。
- 触发条件：任何重复 `setupCanvas`（当前 `main.js` 只调用一次，所以目前无现实故障）。
- 后果：`setupCanvas` 暴露的清理契约是坏的，日后加入重挂载/热重载会出现重复事件与重复绘制。
- 修复代码：

```js
const onDownWrap = e => { onDown(e); applyCursor(); };
const onUpWrap = e => { onUp(e); applyCursor(); };
const onLeaveWrap = () => { if (!drag) store.set(st => st.hoverCell ? { ...st, hoverCell: null } : st); applyCursor(); };
canvas.addEventListener("pointerdown", onDownWrap);
canvas.addEventListener("pointerup", onUpWrap);
canvas.addEventListener("pointercancel", onUpWrap);
canvas.addEventListener("pointerleave", onLeaveWrap);
return () => { ro.disconnect(); unsub(); canvas.removeEventListener("pointerdown", onDownWrap); canvas.removeEventListener("pointerup", onUpWrap); canvas.removeEventListener("pointercancel", onUpWrap); canvas.removeEventListener("pointerleave", onLeaveWrap); canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("wheel", onWheel); canvas.removeEventListener("dblclick", onDblClick); };
```

- 验证方式：连调两次 `setupCanvas` 再 cleanup 两次，画一格只产生一次笔画（撤销一次即回退）。

### 问题 19

- 严重程度：P3
- 文件：`src/style.css:206-208`
- 行号/代码片段：`.topbar .tbtn{order:2;display:none;...}` 与 `.topbar .tbtn[title="导入图片"],.topbar .tbtn[title="导出"],.topbar .tbtn[title="保存云端"]{display:inline-flex}`
- 问题描述：移动端顶栏按钮的可见性靠 `title` 文案精确匹配驱动。
- 证据：代码即证据（选择器依赖文案）。
- 触发条件：任何一次按钮标题调整、缩写或文案统一。
- 后果：移动端顶栏三个按钮会静默消失（无报错、无构建告警），核心入口不可达。
- 修复代码：`app.js` 的 `Btn(...)` 支持传 class，加 `mob-only`；CSS 改为 `.topbar .tbtn.mob-only{display:none}` + `@media (max-width:900px){.topbar .tbtn.mob-only{display:inline-flex}}`。
- 验证方式：改任一按钮 title 后，移动端三个按钮仍显示。

### 问题 20

- 严重程度：P3
- 文件：`test.js`（10 项冒烟）
- 行号/代码片段：全部断言基于 `localStorage["pixto.doc"]` 与桌面 1400×900 视口。
- 问题描述：测试只覆盖桌面 happy path：没有畸形工程导入、空选区复制、localStorage 失败、响应式断点（901/1280 顶栏）、hover 菜单可进入性的断言；残留的 `mobile-check.js`（未跟踪、选择器乱码 `nav.rail button[title^="鐢荤瑪"]`）也不在 `npm test` 里。
- 证据：`test.js` 的 10 个断言列表；`git status` 显示 `mobile-check.js` 未跟踪。
- 触发条件：本次改动（顶栏下拉、标尺、280 色扩色、AI 导入）都没有回归测试保护。
- 后果：本报告里的问题 1/3/6 这类回归可以再次无声上线。
- 修复代码（在既有 test.js 里补一项，保持同样风格）：

```js
// 11. 畸形工程导入应报错且不冻结画布
const bad = { version: 2, width: 20, height: 20, layers: [{ id: "l1", name: "x", visible: true, locked: false, grid: Array.from({ length: 10 }, () => Array(20).fill(null)) }] };
await page.evaluate((d) => localStorage.setItem("pixto.doc", JSON.stringify(d)), bad);
await page.reload(); await page.waitForSelector("#board");
const txt = await page.evaluate(() => document.body.innerText);
assert(txt.includes("打开失败") || txt.includes("工程文件损坏"), "畸形工程应提示错误");
```

- 验证方式：`node test.js` 通过，且把 `src/doc.js` 的校验删掉后该断言失败。

## 存疑点

- 位置：`src/api.js`（`ensureLogin` / `mock-login`）、`src/main.js:16`
  - 疑点：页面加载即自动 `ensureLogin()`，且失败后走 `/auth/mock-login/users` 自动领取账号并写 token 到 `localStorage`。若生产环境未关闭 mock-login，等于公开的“任何人可拿 token”入口，可写他人图纸。属于服务端策略，无法从仓库验证。
  - 需要补充的材料：后端路由是否在生产禁用 `mock-login`、token 有效期/作用域、`savePatternEdit` 是否有服务端归属校验。

- 位置：`src/exporter.js`（`renderExport` 8K 画布 + `canvas.toBlob`）
  - 疑点：8K 宽 × 变高的画布总面积可能超过 Safari/iOS 与低端 Android 的上限，`toBlob` 返回 `null` 时是否被捕获并提示未知（只审到 bundle，未在真机验证）。
  - 需要补充的材料：目标浏览器矩阵，或一次真机 8K 导出验证。

- 位置：`index.html`（构建产物，244.7KB）与 `src/*`
  - 疑点：工作区里 `index.html` 与 `src/*` 同时处于修改状态，未运行 `node build.js` 后比对产物是否与当前 `src` 一致（只确认构建能成功）。若产物过期，线上行为与源码审查结论会不一致。
  - 需要补充的材料：`node build.js && git diff --stat index.html` 的结果。

- 位置：`src/style.css:47-52`（`.rulers-on`）与 `src/app.js:17,22-23`
  - 疑点：`rulers-on` 挂在 `.main` 上，而探针读了 `.stage.classList`（读错节点），标尺实际宽度/坐标与 `drawRulers` 的 `br.left - hr.left` 偏移是否对齐未验证通过；不排除“标尺数字错位 18px”。
  - 需要补充的材料：开启标尺后 `.ruler.h` 的 rect 与 `#board` rect 的实测值。

## 通过项

- 已检查维度：历史栈不变量（undo/redo/beginStroke/commitStroke/apply/replace）。
  - 未发现问题的依据：`src/doc.js` 中 past/future 交换与 pending 清理路径逐条核对，未发现“重复入栈”“撤销后重做丢失”“pending 泄漏”。

- 已检查维度：图层次序与删除/合并。
  - 未发现问题的依据：`reorderLayer`、`deleteLayer` 的 active 回退正确（`layers[i] || layers[i-1]`）；`mergeLayers` 的 `rest.splice(picked[0].idx, 0, merged)` 在被删除项均位于插入点之后的前提下下标正确。

- 已检查维度：本地导入分支的输入校验与错误提示。
  - 未发现问题的依据：`src/dialogs.js:144-147` 有空结果与 200 格上限校验，`src/dialogs.js:141` 对图纸码识别失败抛错，`src/app.js:52-53` 对 `documentFromJson` 抛错有 toast。

- 已检查维度：导出资源生命周期。
  - 未发现问题的依据：`downloadBlob` 在 30s 后 `URL.revokeObjectURL`，`loadImage` 产生的 dataURL 不进入 ObjectURL 泄漏路径。

- 已检查维度：`src/ui.js` 的 keyed diff 与卸载。
  - 未发现问题的依据：`patchChildren` 的 `used` 集合保证不重复卸载，key 命中走移动分支，`ref` 清理与 `on*` 解绑路径完整。

- 已检查维度：打包与冒烟。
  - 未发现问题的依据：`node build.js` 成功（244.7KB），`node test.js` 10 项 ALL PASS（含“无 console error”断言）。

- 已检查维度：`src/colors.js` 的 Lab/色彩转换与 `PALETTE_SETS`。
  - 未发现问题的依据：色差计算与 `COLOR_LAB` 重建顺序一致，`applyServerColors` 后 `COLOR_MAP/HEX_MAP` 同步重建（未发现映射错位）。

## 审查范围声明

- 已审查材料：`src/app.js`、`src/canvas.js`、`src/colors.js`、`src/dialogs.js`、`src/doc.js`、`src/exporter.js`、`src/icons.js`、`src/main.js`、`src/shared.js`、`src/state.js`、`src/ui.js`、`src/style.css`、`build.js`、`test.js`、`package.json` 全文；`git log/status/diff`（本次变更集 709+/188-）；`index.html` 仅审构建产物大小与结构；并用 Chromium（系统 Chrome）+ Playwright 实跑 5 个针对性探针（临时脚本 `_review_probe*.js` 已删除）。
- 未覆盖材料：`HANDOFF.md` 全文（只看了变更计数）、`node_modules`、后端 API 实现（`wq262.huaqingsoft.com`）、真实移动设备/触屏、`mobile-check.js` 残留脚本、`index.html` 逐行、8K 导出真机表现。
