# HANDOFF-1 — MARD 拼豆助手离线复刻（单文件 HTML + Canvas）

> 生成时间：2026-12-03T17:02:15
> 交接 ID：handoff-1（首篇）
> 上一份交接：无

## 1. 目标与概况
- **任务目标**：复刻 https://pixto.mardtoys.cn/?_v=103（"MARD 拼豆助手"拼豆图纸编辑器）的编辑功能，交付**纯 HTML + Canvas 单文件**。编辑器本体离线可用；**AI 图纸能力接入小程序后端**（上传图片→服务端生成图纸→本地编辑→回存重出图纸）。
- **当前阶段**：编辑器本体功能收尾完成；AI 后端功能（登录/上传/生成/编辑回存）已实现并通过浏览器端到端测试。
- **整体进度**：约 95%。
- **后端**：base `https://wq262.huaqingsoft.com/api`，鉴权 `Authorization: Bearer {token}`，统一返回 `{code,message,data}`。使用 `/auth/mock-login` 模拟登录（仅 local 环境开放）。详见 `src/api.js`。

## 2. 已完成的工作（Completed Work）
- [x] 逆向分析参考站（React 19 + Vite SPA）：色卡、文档格式、转换算法、导出渲染、交互方式。参考文件保留在 `D:\开发\pixto-ref\app.js`、`index.css`（只读）。
- [x] `src/colors.js` — 完整 MARD 色卡（221 基础 + 59 扩展）、PALETTE_SETS（24/48/72/96/120/144/221/280）、Lab 空间 `nearestColor`（含 F11/G8、F13/A14 消歧）、`similarColors`、`convertImage`（cartoon/vivid/portrait/restoration/photo，K-means + 4x 超采样 + 暗部加权）、`detectPixelGrid`、`denoiseToGrid`、`decodeMardCode`、`gridThumbnail`、`gridToPngBlob`。
- [x] `src/doc.js` — 文档模型 v2（多图层）、图层操作、`resizeDoc`、JSON 序列化/反序列化（兼容旧扁平格式）、历史栈（`createHistory`/`historyUndo`/`historyRedo`/`historyBeginStroke`/`historyCommitStroke`/`historyApply`/`historyReplace`，LIMIT=100）。
- [x] `src/exporter.js` — `renderExport`（2K/4K/8K 图纸 PNG：品牌红头部、色号、网格、坐标轴、阴影、水印、作者行、色卡图例、二维码）、自包含 QR 编码器（无外部库）、`downloadBlob`、`gridToVox`（MagicaVoxel）。
- [x] `src/icons.js` — 内联 lucide 风格 SVG 图标集 `icon(name, size, cls)`。
- [x] `src/ui.js` — 极简 UI 运行时：`h()` vnode + keyed DOM diff（`patch`/`patchChildren`）+ 全局 store（`createStore`/`render`），rAF 合并整树重渲染。
- [x] `src/state.js` — 纯函数状态层 `(s, ...) => s'`，共 82 个导出（工具/色卡/缩放/撤销/笔画/选区全套/图层/文档/导入导出选项/拼装模式）。
- [x] `src/canvas.js` — `setupCanvas(canvas, store)`：视图变换、分层渲染（棋盘格/网格/5 格强调/色号/选区虚线/裁剪暗化/拼装覆盖/hover/形状预览）、指针交互（抓手/画笔/橡皮/填充/选择/吸管/替换，镜像 H/V，线/矩形/圆形，平移，Ctrl+滚轮缩放，双击适应）、右键菜单、ResizeObserver；API 挂在 `storeRef.api`（`setupCanvas` 内 `store.api = { fitView, zoomAt, setView, draw, cellAt }`）。
- [x] `src/style.css` — 全部样式（含响应式 ≤900px 时侧栏抽屉化、工具栏浮底）。
- [x] `src/app.js` — 根视图：顶栏、工具栏、图层面板（缩略图/显隐/锁定/透明度/复制/上下移/删除/双击重命名）、色卡面板（当前色 + 相似色 + 搜索/排序/全部-已用筛选 + 色卡集切换）、状态栏、确认框、右键菜单、对话框路由。
- [x] `src/dialogs.js` — 导出（图纸 PNG / 像素图 PNG / 工程 JSON / VOX，带预览与统计）、导入（9 种模式 + 点击/拖拽上传 + 预览）、裁剪、调整尺寸、新建模板、快捷键说明。
- [x] `src/shared.js` — `storeRef`、`openFile`、`fileToDataUrl`、`downloadText`（用于打破 app ↔ dialogs 循环依赖）。
- [x] `src/main.js` — 入口：创建 store、挂载、键盘快捷键（Ctrl+Z/Y/S/A/D/C/X/V、Delete、Esc、方向键、H/S/I/G/B/E/R/D、+/-/F）、自动保存到 localStorage（`pixto.doc` / `pixto.prefs`）。
- [x] `src/api.js` — 小程序后端 API 封装：`call()` 统一鉴权与 `{code,message,data}` 校验；`mockLogin/loginUserId/ensureLogin/refreshMe`（自动挑 count>0 的账号）；`uploadImage/getBeanPalettes/getPaletteColors/allServerColors/submitPixelImage/getPixelImageStatus/getPixelImagePattern/savePatternEdit/renderPattern`；`matrixToLocal`（服务器色码→本地色号，按 hex 精确匹配再 Lab 最近似）、`localToCode`（反向）。token 存 localStorage `pixto.apiToken`。
- [x] AI 图纸导入（dialogs.js `generateAi`）：上传→提交（扣 1 次）→每 3 秒轮询 status→取图纸→转本地色号→导入；`aiPreview` 缓存按 `src|w|h|maxColors|paletteKey` 去重，避免"预览"后"导入"重复扣次数。
- [x] 保存云端（dialogs.js `saveCloud`）：对比当前文档与生成时矩阵的差异→`pattern/edit` 分批(≤20000)→`pattern/render` 重出图纸+海报；无改动提示"无需保存"。
- [x] 顶栏用户徽章（昵称·剩余次数）+ 有 AI 任务时显示"保存云端"按钮。
- [x] `build.js` — 零依赖打包器：每个模块包成 IIFE 并按依赖注入（与 ESM 语义一致），合并 CSS 输出单文件 `index.html`。
- [x] 端到端冒烟测试通过（Chrome headless + Playwright）：加载 → 绘制 3 颗 → 撤销 0 → 重做 3 → 换色 5 → 新建图层 2 个 → 导出预览生成 → 导入对话框 → 新建 26×26；零控制台报错。测试脚本已清理。

## 3. 当前状态（Current State）
- **进行中**：无阻塞项。核心功能闭环已验证，刚完成本轮 bug 修复并清理测试产物。
- **下一步动作**：对照参考站逐项检查交互细节与视觉还原度（见第 5 节清单），优先处理"选择工具的浮动选区拖动"与"拼装模式 UI"。

## 4. 关键决策与理由（Key Decisions）
- **交付形态**：单文件 `index.html`，所有 CSS/JS 内联，双击即开，不依赖 npm/构建/网络。
  **理由**：用户明确要求离线、纯 HTML + Canvas、无需构建即可运行。
- **开发方式**：源码按模块拆在 `src/*.js`，用 `node build.js` 合并成单文件。
  **理由**：可维护性与单文件交付两者兼得。
- **UI 运行时**：自研 `h()` + keyed diff + 全量重渲染（放弃早期 React 风格的组件/hooks 设计）。
  **理由**：组件/hooks 方案在 props 更新与根渲染上出现不一致；全局 store + 整树 diff 更简单且正确。
- **状态层**：所有编辑逻辑为纯函数 `(s, ...) => s'`，视图只读。
  **理由**：便于撤销/重做与测试。
- **打包器设计**：每模块包成 IIFE `(function(deps){ body; return {exports} })(...)`，按拓扑顺序求值。
  **理由**：早期"去 import 直接拼接"方案导致跨模块同名函数互相覆盖（state.js 的 `addLayer` 覆盖 doc.js 的），引发难以排查的运行时错误。
- **历史记录语义**：stroke 期间 `paintCells` 直接修改 `present`，`endStroke` 时把笔画前快照推入 `past`。
  **理由**：一笔画只能产生一条历史；之前的实现每次 pointermove 都入历史且提交方向反了。
- **色彩匹配**：Lab 空间最近邻 + F11/G8、F13/A14 特殊消歧，完全复刻参考站行为。
- **二维码**：自实现 QR 编码器（byte 模式、EC level M、Reed-Solomon）。
  **理由**：保持单文件、无外部依赖。
- **约束**：不做登录/云画廊/图纸码上传/版权锁/SSO/OCR；UI 中文；不保留向后兼容层；不引入当前用不到的抽象。
- **否决的方案**：
  - React 风格组件 + hooks 运行时（props/根渲染不一致，已放弃）。
  - 直接拼接 ES modules 源码（作用域冲突，已放弃）。
  - 在 `setupCanvas` 上挂静态 `_fitted` 标志（时机不可靠，已改为模块内 `fitted` + 等待真实尺寸后 rAF 再 fit）。
  - 用 `innerHTML` 注入 SVG 到 `createElement("svg")`（产生 xhtml 命名空间节点，图标不可见；已改 `createElementNS`）。

## 5. 未完成的工作（Remaining Work）
- [ ] 导入对话框的"像素画 1:1"与"自动识别"模式的尺寸上限处理：当前超过 200 格时用粗采样缩小，应改为提示用户或按比例缩放。（中）
- [ ] 导出图纸在 8K 分辨率下的内存/耗时验证；4K/8K 实际导出文件未人工打开检查。（中）
- [ ] 响应式布局（≤900px）实际在移动端视口验证一次。（中）
- [ ] 正式登录：当前仅 mock-login（local 环境）。接正式微信扫码 SSO 需后端配合。（低）
- [ ] 色号卡选择（mard221/mard291）目前 UI 已提供下拉；如后端新增色号卡可动态读取（`getBeanPalettes`）。
- 已完成：浮动选区拖动 / Shift 扩大选区 / 选区翻转填充、拼装模式侧栏、右键菜单对齐、顶栏"打开"接受 PNG、选区操作改基于可见合成图（活动层为空也能移动/复制）、剪切仅作用于活动层、水印参数错位、粘贴默认位置、画布 API 不再轮询。
## 6. 关键文件与上下文锚点（Key Files & Anchors）
| 文件路径 | 状态 | 说明 |
|---------|------|------|
| `D:\开发\pixto\index.html` | 已生成（165 KB） | **最终交付物**，单文件，直接打开 |
| `D:\开发\pixto\build.js` | 已完成 | 打包脚本；`#L5` 为模块求值顺序 `ORDER`，新增模块必须插入正确位置 |
| `D:\开发\pixto\src\api.js` | 已完成 | 小程序后端 API 封装；依赖 colors.js 的 COLOR_MAP/HEX_MAP/nearestColor，须排在 colors 之后 |
| `D:\开发\pixto\src\shared.js` | 已完成 | 跨视图共享的 storeRef / 文件工具，**排在 ORDER 最前** |
| `D:\开发\pixto\src\ui.js` | 已完成 | UI 运行时；`#L21` SVG 命名空间创建、`#L26` select 初始 value 修正 |
| `D:\开发\pixto\src\doc.js` | 已完成 | 文档模型 + 历史；`#L161` `historyCommitStroke`（笔画提交语义） |
| `D:\开发\pixto\src\state.js` | 已完成 | 纯函数状态层；`#L112` stroke 期间直写 present 的分支 |
| `D:\开发\pixto\src\canvas.js` | 已完成 | 画布渲染与交互；`#L273` `fitted` 首次自适应逻辑；API 挂在 `storeRef.api`（`setupCanvas` 内 `store.api = …`） |
| `D:\开发\pixto\src\colors.js` | 已完成 | 色卡、配色、图片转换、图纸码识别 |
| `D:\开发\pixto\src\exporter.js` | 已完成 | 图纸 PNG 渲染、QR 编码、VOX 导出 |
| `D:\开发\pixto\src\icons.js` | 已完成 | SVG 图标集（依赖 ui.js 的 `h`，故 ui 必须排在 icons 前） |
| `D:\开发\pixto\src\dialogs.js` | 已完成 | 全部对话框 |
| `D:\开发\pixto\src\app.js` | 已完成 | 根视图与面板 |
| `D:\开发\pixto\src\main.js` | 已完成 | 入口、快捷键、自动保存 |
| `D:\开发\pixto\src\style.css` | 已完成 | 全部样式 |
| `D:\开发\pixto\test.js` | 可选 | Playwright 回归测试（9 项），`npm test` / `node test.js`；需本机 Chrome，不要 `npx playwright install` |
| `D:\开发\pixto\ai-test.js` | 可选 | AI 链路浏览器端到端测试（真实服务器，**消耗 1 次生成次数**）：`node ai-test.js` |
| `D:\开发\pixto\node_modules\`、`package.json` | 保留 | 仅 Playwright 本地验证用，运行交付物不需要 |

- **模块求值顺序**（`build.js#L5`）：`shared → colors → api → doc → exporter → ui → icons → state → canvas → dialogs → app → main`。新增模块时必须满足依赖在前。
- **数据格式**：`{version:2, width, height, activeLayerId, layers:[{id,name,visible,locked,opacity,grid}]}`，空格为 `null`（JSON 中为 `""`）。
- **state 关键字段**：`history{past,present,future,pending}`、`zoom/panX/panY`、`selection`（二维 bool 数组）、`clipboard`、`exportOpts`、`importOpts`、`dialog{type,...}`、`contextMenu`、`confirm`、`toast`。
- **默认值**：文档 52×52，颜色 `H7`，色卡集 `"221"`，`SIZES = [16,26,29,32,39,52,58,64,78,104]`。
- **构建/运行**：`cd 'D:\开发\pixto'; node build.js` → 打开 `index.html`。无需 npm。
- **本地验证环境**：Chrome 在 `C:\Program Files\Google\Chrome\Application\chrome.exe`；Playwright 用 `chromium.launch({ channel: "chrome" })`，**不要** `npx playwright install`（下载超时 10 分钟未完成）。回归测试：`node test.js`（当前 8 项 ALL PASS）。

## 7. 风险与注意事项（Risks）
- `build.js` 的 `analyze()` 用正则解析 import/export，只支持单行 `import {...} from` / `import * as X from` / 顶层 `export`。写多行 import 或 `export default` 会抛错（已做防护，会直接报出文件名）。
- 源文件为 CRLF 行尾，`edit` 工具做多行精确匹配时可能失败；遇到时按行号用 PowerShell 或改用单行匹配。
- exporter.js 的品牌 logo 从 `img.alicdn.com` 加载，离线时静默回退为无 logo（不影响导出）。
- 测试时 localStorage 会残留上一轮文档，验证"新建/撤销"行为前需先 `localStorage.clear()` 再 reload，否则会误判。
- 冒烟测试脚本已删除；若需回归测试，需重写（参考本篇第 8 节步骤）。

## 8. 验证方式（How to Verify）
1. 重新构建：`cd 'D:\开发\pixto'; node build.js`，应输出 `built ... index.html ~165KB`。
2. 语法检查：`node -e "const m=require('fs').readFileSync('index.html','utf8');new Function(m.split('<script>')[1].split('</script>')[0]);console.log('ok')"`。
3. 浏览器打开 `index.html`，确认：网格居中且铺满画布区、缩放显示约 68%、工具栏与顶栏图标可见、色卡下拉显示"全色卡 221"。
4. 功能：按 B 拖动绘制 → 状态栏颗数增加 → Ctrl+Z 归零 → Ctrl+Y 恢复；点"新建图层"出现第 2 行；点"导出" → "生成预览"出现图纸缩略图。
5. 控制台（F12）应无报错。
6. AI 链路：顶栏"导入图片"→选"AI 像素图"→上传图片→"转换预览"（约 20~30s，扣 1 次）→"导入"→编辑→"保存云端"（重出图纸/海报）。可跑 `node ai-test.js` 自动验证（会耗 1 次）。

## 9. 续接指令（Resume Prompt）
> 把以下内容作为新对话的开场输入即可无缝续接：
> "请基于以下交接单继续任务，不要重复已完成的工作：<粘贴本交接单>"
>
> 接收方（新会话）应按"恢复模式（Handoff In）"执行：完整性检查 → 分级装载 →
> 锚点校验 → 差异确认 → 从第 5 节高优先级待办（浮动选区拖动、拼装模式面板）续接。
