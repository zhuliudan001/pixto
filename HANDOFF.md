# HANDOFF-1 — MARD 拼豆助手离线复刻（单文件 HTML + Canvas）

> 生成时间：2026-12-03T17:02:15
> 交接 ID：handoff-1（首篇）
> 上一份交接：无

## 1. 目标与概况
- **任务目标**：复刻 https://pixto.mardtoys.cn/?_v=103（"MARD 拼豆助手"拼豆图纸编辑器）的编辑功能，交付**纯 HTML + Canvas 单文件**。编辑器本体离线可用；**AI 图纸能力接入小程序后端**（上传图片→服务端生成图纸→本地编辑→回存重出图纸）。
- **当前阶段**：编辑器本体功能收尾完成；AI 后端功能（登录/上传/生成/编辑回存）已实现并通过浏览器端到端测试；代码审查（20 项）已出报告并全部整改，`node test.js` 19 项 ALL PASS。
- **整体进度**：约 99%（余下为第 5 节的 8K 验证、无跟踪文件清理、原图相关增强）。
- **后端**：base `https://wq262.huaqingsoft.com/api`，鉴权 `Authorization: Bearer {token}`，统一返回 `{code,message,data}`。使用 `/auth/mock-login` 模拟登录（仅 local 环境开放）。详见 `src/api.js`。

## 2. 已完成的工作（Completed Work）
- [x] 逆向分析参考站（React 19 + Vite SPA）：色卡、文档格式、转换算法、导出渲染、交互方式。参考文件保留在 `D:\开发\pixto\pixto-ref\app.js`、`index.css`（只读，已 `.gitignore`，不入库）。
- [x] `src/colors.js` — 完整 MARD 色卡（221 基础 + 59 扩展）、PALETTE_SETS（24/48/72/96/120/144/221/280）、Lab 空间 `nearestColor`（含 F11/G8、F13/A14 消歧）、`similarColors`、`convertImage`（cartoon/vivid/portrait/restoration/photo，K-means + 4x 超采样 + 暗部加权）、`detectPixelGrid`、`denoiseToGrid`、`decodeMardCode`、`gridThumbnail`、`gridToPngBlob`。`applyServerColors(palettes)`：用 `/bean-palette-colors` 数据就地覆盖同 id 的本地色值、补全缺失色（含 ZG 系列），重建 `COLOR_MAP/HEX_MAP/COLOR_LAB`，并写入 `SERVER_PALETTES`；内部 id 不变（服务器 `A01`→内部 `A1`）。
- [x] 色卡面板接入真色卡接口：面板「色卡」下拉由 `s.beanPalettes`（`/bean-palettes`：`mard221` 221 色 / `mard291` 291 色）驱动，色号列表由 `allowedColorIds(curKey)` 按所选色卡过滤；`main.js` 启动时拉取两个色卡的全部色号并 `applyServerColors`。旧的数值上限（24/48/…/280）只保留在 `allowedColorIds` 兼容分支，不再出现在下拉。swatch 的 `title` 带官方中文名（如 `A1 #faf4c8 浅黄`），搜索同时匹配色号/色值/名称（如搜“红”得 62 色）；当前色与“相似色”推荐均基于官方色卡 Lab 色差（`similarColors(id,n,allowed,maxDist)` 新增色差阈值 maxDist=30 做收敛，少于 3 个则回退最近 n 个）。
- [x] `src/doc.js` — 文档模型 v2（多图层）、图层操作、`resizeDoc`、JSON 序列化/反序列化（兼容旧扁平格式）、历史栈（`createHistory`/`historyUndo`/`historyRedo`/`historyBeginStroke`/`historyCommitStroke`/`historyApply`/`historyReplace`，LIMIT=100）。
- [x] `src/exporter.js` — `renderExport`（2K/4K/8K 图纸 PNG：品牌红头部、色号、网格、坐标轴、阴影、水印、作者行、色卡图例、二维码）、自包含 QR 编码器（无外部库）、`downloadBlob`、`gridToVox`（MagicaVoxel）。
- [x] `src/icons.js` — 内联 lucide 风格 SVG 图标集 `icon(name, size, cls)`。
- [x] `src/ui.js` — 极简 UI 运行时：`h()` vnode + keyed DOM diff（`patch`/`patchChildren`）+ 全局 store（`createStore`/`render`），rAF 合并整树重渲染。
- [x] `src/state.js` — 纯函数状态层 `(s, ...) => s'`，共 82 个导出（工具/色卡/缩放/撤销/笔画/选区全套/图层/文档/导入导出选项/拼装模式）。
- [x] `src/canvas.js` — `setupCanvas(canvas, store)`：视图变换、分层渲染（棋盘格/网格/5 格强调/色号/选区虚线/裁剪暗化/拼装覆盖/hover/形状预览）、指针交互（抓手/画笔/橡皮/填充/选择/吸管/替换，镜像 H/V，线/矩形/圆形，平移，Ctrl+滚轮缩放，双击适应）、右键菜单、ResizeObserver；API 挂在 `storeRef.api`（`setupCanvas` 内 `store.api = { fitView, zoomAt, setView, draw, cellAt }`）。
- [x] `src/style.css` — 全部样式（含响应式 ≤900px 时侧栏抽屉化、工具栏浮底）。手机端工具条每个按钮显示中文短标签（`.rail button .rl`，桌面隐藏）；`.mob-float` 默认贴底，仅 `.main:has(.side:not(.left).open)` 时抬到展开面板之上。
- [x] `src/app.js` — 根视图：顶栏、工具栏、图层面板（缩略图/显隐/锁定/透明度/复制/上下移/删除/双击重命名）、色卡面板（当前色 + 相似色 + 搜索/排序/全部-已用筛选 + 色卡集切换）、状态栏、确认框、右键菜单、对话框路由。
- [x] `src/dialogs.js` — 导出（图纸 PNG / 像素图 PNG / 工程 JSON / VOX，带预览与统计）、导入（9 种模式 + 点击/拖拽上传 + 预览）、裁剪、调整尺寸、新建模板、快捷键说明。
- [x] `src/shared.js` — `storeRef`、`openFile`、`fileToDataUrl`、`downloadText`（用于打破 app ↔ dialogs 循环依赖）。
- [x] `src/main.js` — 入口：创建 store、挂载、键盘快捷键（Ctrl+Z/Y/S/A/D/C/X/V、Delete、Esc、方向键、H/S/I/G/B/E/R/D、+/-/F）、自动保存到 localStorage（`pixto.doc` / `pixto.prefs`）。
- [x] `src/api.js` — 小程序后端 API 封装：`call()` 统一鉴权与 `{code,message,data}` 校验；`mockLogin/loginUserId/ensureLogin/refreshMe`（自动挑 count>0 的账号）；`uploadImage/getBeanPalettes/getPaletteColors/allServerColors/submitPixelImage/getPixelImageStatus/getPixelImagePattern/savePatternEdit/renderPattern`；`matrixToLocal`（服务器色码→本地色号，按 hex 精确匹配再 Lab 最近似）、`localToCode`（反向）。token 存 localStorage `pixto.apiToken`。
- [x] AI 图纸导入（dialogs.js `generateAi`）：上传→提交（扣 1 次）→每 3 秒轮询 status→取图纸→转本地色号→导入；`aiPreview` 缓存按 `src|w|h|maxColors|paletteKey` 去重，避免"预览"后"导入"重复扣次数。
- [x] 保存云端（dialogs.js `saveCloud`）：对比当前文档与生成时矩阵的差异→`pattern/edit` 分批(≤20000)→`pattern/render` 重出图纸+海报；无改动提示"无需保存"。
- [x] 顶栏用户徽章（昵称·剩余次数）+ 有 AI 任务时显示"保存云端"按钮。
- [x] `build.js` — 零依赖打包器：每个模块包成 IIFE 并按依赖注入（与 ESM 语义一致），合并 CSS 输出单文件 `index.html`。
- [x] Playwright 回归测试 `test.js`（19 项：绘制/撤销重做/图层/形状草稿/九宫格/双击填充/Dock 拖拽/1280 布局/手机布局/空选区复制/畸形工程回落等），`node test.js` → ALL PASS。
- [x] 代码审查：`CODE_REVIEW.md`（20 项，P0×1 / P1×4 / P2×10 / P3×5，含复现步骤与最小修复代码）已产出；20 项全部在 `src/` 落地，关键锚点见第 3 节 2026-12-08 条目。

## 3. 当前状态（Current State）
- **本轮（2026-12-08 晚）补齐参考站 5 项缺功能**：
  - 新增 `src/colorId.js`（纯本地色号识别，无 OCR）：采样最长边 480；白判定 `r,g,b>220`；4 邻域 flood fill；过滤 `面积 > max(24, 100·s²)` 且 `边长 > max(3, 5·s)`；每块按 `floor(c/20)` 分桶取平均主色；`nearestLab` 距离 `<20` 才采纳；全图亮度 `0.299r+0.587g+0.114b > 180` 时补 `H2`（白）。返回按像素数降序 `[{id,px,pct}]`，无结果 `null`。
  - `src/colors.js` 在 `similarColors` 前新增 `nearestLab(rgb, allowedIds)`（纯 Lab 距离，不复刻 `nearestColor` 的 F11/G8、F13/A14 消歧）。
  - 导入对话框图片下方新增「裁剪 / 识别颜色」→ `ImageCropDialog`（`src/dialogs.js`）：620×380 canvas，contain 绘制原图 + 暗区遮罩 + 白框 + 4 角手柄（命中容差 10 图片像素）；**未保存选区时在框内拖动即新建选区**（初始整图框只作显示，否则无法框选子区域）；按钮「重置选区/识别颜色/使用原图/应用裁剪」。识别结果 `.cid-chip`（色点+色号+名称+占比，点击移除、下拉补色号）→「应用为限定色板（N 色）」写 `s.colorFilter` 后重开导入框；「应用裁剪」输出 PNG dataURL 回写 `importOpts.src`。
  - AI 导入成功时 `shrinkImage(src, 1280, 0.82)` 白底重编码 JPEG 存入 `doc.source = {src,name,w,h}`；`src/doc.js` 新增 `parseSource`（只接受 `^data:image/`），`documentToJson` 输出、`documentFromJson` 三处构建都赋值；`docsEqual` 不比较 source。
  - 查看原图：`s.view: "grid"|"source"`；`src/canvas.js` 模块级源图缓存 + `drawSource`（白底 contain + 1px 描边），source 视图 `draw()` 提前 return、按下即平移、不更新 hoverCell、光标 `grab/grabbing`；顶栏「原图」（无 source 时 disabled）、手机浮动组、`O` 键切换。
  - 专注模式：`s.focus` → `#app.focus` 隐藏顶栏/工具条/侧栏/色板/状态栏/视图卡/图层卡/悬浮预览；`F` 切换、`Shift+F` 适应窗口（原 `F=fitView` 语义让位）、`Esc` 退出；画布顶部「退出专注 (Esc)」胶囊。
  - 图层悬浮预览：图层卡与移动端图层抽屉头部「悬浮预览」开关 → `LayerPreview` 浮层：220×220 缩略图、标题栏拖动（clamp 视口，位置存模块变量，关闭再开保持）、`←/→` 切层、`×` 关闭、底部 `当前/总数 · 锁定/可见/已隐藏 · 不透明度%`。
  - 视图开关卡合并为一张 2×2 卡片（`ViewCards` 只渲染一个 `.vcard` + `.vcard{display:grid;grid-template-columns:1fr 1fr}`），不再上下两张。
  - 快捷键表更新：`F / Shift+F`、`O` 两条。验证：`node build.js` → 313,988 字节 / SHA1 `628CE0C42B43B93C84D06DAC32805F7A5BD13024`；`node test.js` 19 项 ALL PASS；临时 Playwright 探针（已删）实测：裁剪 300×200→163×100、识别 `F25/C20/B12/G10/H2`（白 1%）限定 4 色后色板只剩 4 格、source 视图切换后平移不落子且 `O` 回图纸、`F`/`Esc` 专注、悬浮预览切层与拖动（531→437），零 pageerror。
- **部署包（2026-12-08）**：`index.html` 已交付（317,731 字节，SHA1 `B7AD7D79C2DB1362B9DE2050D4F1B78582DCCD5D`，与 `dist/index.html` 完全一致）。部署说明已从临时包内提升为仓库根目录 `DEPLOY.md`（含静态托管/Nginx/OSS 三种方式、自检步骤、证书过期阻塞）；原 `dist/`、`pixto-deploy.zip` 已删除（纯重复产物，按需 `Compress-Archive` 重建）。部署态已用 HTTP 源探针验证：真色卡 221 格（含官方中文名）、模拟登录「剩 1123 次」、绘制落子、导出 `mard-52x52-chart.png`、无控制台报错；后端 `/api` 返回 `Access-Control-Allow-Origin: *`，静态托管可跨域直连。**服务器侧阻塞**：`wq262cdn.huaqingsoft.com` 证书 2026-12-07 23:59 GMT 已过期（GoGetSSL `*.huaqingsoft.com`，`CERT_HAS_EXPIRED`），头像/上传图/AI 图纸在浏览器全部 `ERR_CERT_DATE_INVALID` → AI 导入当前不可用，需运维续期（前端无法绕过）。
- **UI（2026-12-08）**：右上视图开关合并为单张卡、一行 4 键（网格 / 图层 / 色号 / 标尺，约 255×38）；模板卡尺寸仅保留 29 / 52 / 104；导出图纸页眉 logo 右侧加粗标题「美旗星拼豆图纸」；导出弹窗改为「标题 + 标签条 + 双栏卡片」（左：输出 / 图纸标注 / 署名与水印，右：统计与色号图例），导入弹窗改为「左预览 + 右设置」（输出尺寸 / 配色 / AI 提示），≤720px 自动单列。
- **进行中**：无阻塞项。`node test.js` 19 项 ALL PASS；`node build.js` 输出 304.2KB，`index.html` 实际 317,731 字节，且重建后 SHA1 与工作区完全一致（交付物与 `src/` 同步）；零控制台报错。
- **本轮（2026-12-08）交接核对：审查 20 项逐条验证 + 文档纠偏**：
  - 验证方式：逐条对照 `src/` 当前代码 + Playwright 实测（顶栏 901～1440 七档视口、`scrollWidth==clientWidth`、无按钮越界；`node build.js` 重建 SHA1 一致；`node test.js` ALL PASS）。
  - 整改锚点（行号为 2026-12-08 工作区）：工程文件深校验 `src/doc.js:143-169`（非数组/非对象/空图层/尺寸不符四处抛错）；自动保存仅 doc|prefs 变化才落盘 + 配额失败 toast `src/main.js:24-33`；空选区复制/剪切守卫 `src/state.js:237`；AI 导入空结果与 200 格上限 `src/dialogs.js:117-118`；选区越界只接受界内移动（界外珠子留在原处）`src/state.js:266-271`；`saveLS` 返回成功与否 `src/state.js:12`；拼装进度循环外 flatten `src/state.js:354`；VOX 调色板 255 上限 `src/exporter.js:224`；服务器色值正则白名单 `src/colors.js:51`；oneToOne 超限抛错 `src/colors.js:168`；K-means/量化分批 `await` 让出主线程 `src/colors.js:151,201`；toast 带 id 防误清 `src/state.js:48`；右键菜单只在 open 时取时间戳 `src/app.js:53`；canvas 监听具名可移除 `src/canvas.js:481`；移动端按钮 `.tbtn.mob-only` 类名驱动 `src/style.css:208`。
  - **与报告不符的两条需注意**：①顶栏溢出不是“折叠文本修复”，而是顶栏整体改版——旧 14 按钮 `.menu` 行被 `TopBar` 的 `.navacts`（`src/app.js:59-90`，宽屏仅图标 + 导入/导出文字）取代，`.navacts` 在 ≤900px 隐藏（`src/style.css:404`），因此旧 1024/1280 溢出问题已消失；②悬停菜单（`menuHover/MenuDrop`）连同 6px 间隙问题一并删除，改为左侧 46px Dock 点击展开（无 hover 交互）。
  - `test.js` 由 10 项扩到 19 项（新增空选区复制、畸形工程回落、形状草稿 Enter/Esc、九宫格、双击填充、1280 顶栏与视图卡、Dock 拖拽吸附、导入对话框仅 AI、手机布局）。
  - 工作区尚未提交：11 个已改文件（`HANDOFF.md`/`index.html`/`src/*`/`test.js`）+ 未跟踪 `CODE_REVIEW.md`、`mobile-check.js`。
- **本轮（2026-12-07）A 档复刻：布局 + 交互 1-7 对照参考站**：
  - **布局**：红底顶栏（logo + 新建 / 打开 / 保存 / 保存云端 / 裁剪 / 尺寸 / 快捷键 + 导入 / 导出 / 剩余次数 + 头像；桌面功能按钮直接排在导航栏上，手机端收进头像菜单）；左 72px 图标工具条（拖动 V / 选区 M / 画笔 B / 取色 I / 替换 H / 擦除 E / 删色 D / 填充 / 镜像，非默认模式显示角标）；画布左上「模板」卡（宽高、预设尺寸、网格线密度 无/1x/5x）；右上两组开关卡（网格 G / 图层、色号 A / 标尺 R）；左下撤销重做；右下缩放 + 适应 + 拼装/设计；底部色板（全部/已用、红色色卡胶囊、搜索、排序、当前色+相似色、展开大色板）。桌面取消状态栏与左侧 Dock，图层面板为可拖动浮动卡（双击归位）。手机端保留原布局（底部工具条 / 浮动卡 / 底部色卡面板），新增头像菜单。
  - **选区**：点击=智能轮廓（连通珠子），长按或右键=同色连选，拖动=矩形框选；浮条 +/− 进入加/减模式（单击加减一颗、双击加减周围同色）、同色全选、复制/剪切/粘贴/镜像/删除；Shift 加选、Alt 减选；选区内按下拖动=移动，单击=取消。
  - **画笔形状**：工具条 画笔/擦除 长按（触屏）或右键（鼠标）选 自由/直线/矩形/圆形；拖动后进入草稿，浮条 空心↔实心 / 1:1 / 确认(Enter) / 取消(Esc)，确认时应用镜像；按住拖动可移动草稿。
  - **相似色九宫格**：画笔长按 500ms（鼠标/触屏）或替换工具长按 → 3×3 相似色（中心为原色），选色即关闭；替换模式下选色=整体替换该色；「更多」打开右键菜单。
  - **双击填充**：画笔双击同一颗珠子 → 把该珠子原颜色的连通区域填成当前色（填充工具保留）。
  - **快捷键**：V/M/B/I/H/E/D，空格=临时拖动，Alt=临时取色，G=网格三态，R=标尺，A=色号，F=适应窗口，Esc 逐层关闭并回到拖动。
  - **代码**：`state.js` 新增 `setSelArm/selectRegion/selectBlob/selectCell/selectContour(op)/selectRect(op)/patchShapeDraft/commitShape/cancelShape/fillRegion/setGridDensity/openColorGrid/closeColorGrid/flipDoc/setMirror/setSelMode`；`shared.js` 新增 `shapeCells/mirrorCells/keys`；`canvas.js` 交互重写（`store.api` 增 `cellRect/menuAt`）；`app.js` 全量重写（`TopBar/UserMenu/ToolRail/TemplateCard/ViewCards/LayerCard/MirrorPop/SelBar/ShapeBar/ColorGrid/PalBar`）。
- **本轮（2026-12-07）收尾：导航栏化菜单 / 去预览框 / 品牌色**：
  - 头像下拉菜单的功能（新建、打开、保存、保存云端、裁剪、尺寸、快捷键）移到桌面顶栏 `.navacts`，头像改为静态头像 + 「剩 N 次」；手机端仍用头像菜单。
  - 导入 / 导出对话框移除 `.prev` 预览框与「生成预览」按钮；导入不再生成 `importPreview`（`src/dialogs.js`、`src/state.js`）。
  - 主题色统一为小程序品牌主色 `#D4363C`（`--accent:#D4363C; --accent2:#A82A30`），替换全部 `#E6002D`，浅蓝底改浅红 `#fde8ea/#fdf0f1/#fff1f2`。
  - `node build.js` → 276.2KB，`node test.js` 19 项 ALL PASS；桌面 1440×900 实测 topbar 高 50、navacts 404px、导入/导出/头像均在视口内，零控制台报错。
  - **手机端修复（后续）**：顶栏去掉重复头像（原 `.user-badge .ua` + `.avatar` 两个圆头像），统一为「剩 N 次」文本 + 单个可点头像；底部工具条在 ≤430px 压缩为 37px 按钮、无间隙，390/360 均无横向滚动；导出对话框顶部 tab 在手机上单独一行并可横向滚动，标题不再被挤压。
- **本轮（2026-12-05）变更**：
  - 顶栏图标语义化：新建=`filePlus`、打开=`folderOpen`、保存=`save`、保存云端=`cloud`、导入=`image`、裁剪=`crop`、尺寸=`maximize2`、设计=`grid`、拼装=`beads`、导出=`download`、适应窗口=`maximize`（`src/icons.js`+`src/app.js`）。
  - 桌面取消左侧常驻图层栏，改为顶栏「图层」「视图」下拉菜单（悬停即开、点击钉住、再点关闭；`state.js` `menuHover/menuClick` + `layerMenuOpen/viewMenuOpen/layerMenuPin/viewMenuPin`，组件 `MenuDrop/LayersDropdown/ViewDropdown`）。移动端仍用底部图层抽屉。
  - 标尺可用：`.stage` 内新增 `canvas.ruler.h/.v`，`canvas.js drawRulers` 绘制刻度数字；`.rulers-on` 时画布让出 18px。
  - 镜像可视反馈：开镜像 H/V 时画布画红色虚线中轴（`canvas.js draw`）；实测镜像落子本身本就生效（1→3 颗）。
  - 色号默认按用量排序（`paletteSort:"count"`）；`.swatches` 格子改 `minmax(34px,1fr)` 稍大。
  - 教训：绝对定位 canvas 必须显式 `width/height:100%`（仅 left/right/top/bottom 会保持内在 300×150）。ruler 画布同理——此前 `.ruler.h{left:0;right:0}` 是替换元素、`width:auto` 不拉伸，实际只有 ~23px 宽（几乎不可见）；已改为 `.ruler.h{width:100%}`、`.ruler.v{height:calc(100% - 18px)}`，标尺现已正常显示刻度与数字。
  - 滚轮：画布滚轮由“平移”改为**始终缩放**（`canvas.js onWheel` → `zoomAt`，不再需要 Ctrl）。
  - `.rail` 桌面端也显示中文短标签（`.rail button .rl` 默认 `display:block`，rail 宽 66px、按钮纵向排列）。
  - 顶栏「图层/视图」移除，改为左侧 46px 固定 Dock（`SideDock`，`state.dockPanel`）：点击展开/再点或 X 关闭，**不使用 hover**；面板固定在画布上方显示（图层面板：合并/新建/关闭 + LayerRow；视图面板：显示网格/标尺/色号/适应窗口）。面板可拖拽标题栏**浮动**（`app.js dockFloat`）、双击标题栏或拖回左侧（≤72px）**重新吸附停靠**，靠近右边缘自动贴边。
  - 顶栏去掉“离线版”副标题；`ui.js` 的 `patch()` 补上 `innerHTML` 同步——修复图标与标签错位一格的根因（SVG 的 innerHTML 在复用节点上永不更新）。
  - 鼠标样式随工具变化：`canvas.js applyCursor()`（hand→`grab`、拖动平移→`grabbing`、eyedropper→`copy`、assembly→`pointer`，pen/eraser/select/fill/replace/deleteColor→`crosshair`），在 `draw`/`pointerdown`/`pointerup`/`pointercancel`/`pointerleave` 时刷新。
  - 标尺与网格融为一体：`.ruler` 背景改 `#e5e7eb`（与画布同色）、去掉分隔边框；`drawRulers` 不再填白底/画分隔线，只保留刻度与数字（数字对齐网格线）。
  - 图层透明度真实生效：`src/doc.js` 的 `flatten()` / `mergeLayers()` 检测到半透明图层时，从白底按每层 `opacity` 逐格 alpha 合成 RGB，再用 `nearestColor` 量化回色卡（颜色字符串缓存）；0 透明=空格。`app.js drawThumb` 按 `layer.opacity` 绘制缩略图。修复导出/预览/合并可见丢透明度。
  - 导入仅保留 AI 像素图：删除「转换模式」10 个 tab、「转换预览」按钮与 `modeHint`；对话框固定 宽/高/颜色数上限/色号卡 + 状态区，底部仅「取消」「导入」（busy 显示“生成中…”）；顶栏「导入」移到「导出」左侧紧邻。
  - **CODE_REVIEW.md 20 项已整改（P0–P3）**，逐条锚点见本节 2026-12-08 条目。实际处置与报告措辞有两处差异：顶栏溢出是靠顶栏改版（`.navacts` + 图标化）消除，而非“折叠文本”；悬停菜单整组删除改为点击式 Dock，而非“修好可移入”。工程文件结构深度校验 `src/doc.js:143-169`、自动保存仅文档/prefs 变化时写盘+失败提示 `src/main.js:24-33`、空选区复制/剪切不崩 `src/state.js:237`、AI 导入尺寸与空图层校验 `src/dialogs.js:117-118`、重命名/尺寸弹窗草稿写回 state `src/app.js:493` / `src/dialogs.js:232`、选区越界不丢珠 `src/state.js:266-271`、保存失败可见 `src/state.js:12`、拼装进度去 O(n²) `src/state.js:354`、VOX 调色板越界 `src/exporter.js:224`、服务器色值格式校验 `src/colors.js:51`、oneToOne 不静默截断 `src/colors.js:168`、转换器让出主线程 `src/colors.js:151,201`；`test.js` 现为 19 项。
- **下一步动作**：参考站第 8 项中「专注模式 / 裁剪原图 / 查看原图」已完成（见上一条）；剩余「像素还原 / 透明背景 / 降噪 / 锐化」未做，其余见第 5 节。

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
- [x] 导入/尺寸上限：本地像素画 1:1 在图片大于目标时直接报错（`src/colors.js:168`），AI 结果为空或超过 200 格报错（`src/dialogs.js:117-118`）；自动识别模式仍会拒绝 >200 格结果。
- [ ] 导出图纸在 8K 分辨率下的内存/耗时验证；4K/8K 实际导出文件未人工打开检查。（中）
- [x] 响应式布局（≤900px）移动端视口验证并重做为 MARD 参考站布局：红底品牌顶栏 + 图标化操作、左上 W/H 尺寸卡、右上视图开关卡（网格/色号/标尺/图层）、底部常驻色卡面板（可收起）、底部浮动 撤销/重做 + 适应窗口/色卡 FAB。（已用 390×844 触屏验证）
- [ ] 正式登录：当前仅 mock-login（local 环境）。接正式微信扫码 SSO 需后端配合。（低）
- [x] 仓库清理：删除一次性探针 `mobile-check.js`（硬编码 `file:///D:/%E5%BC%80%E5%8F%91/pixto/index.html` + 乱码选择器）与压缩工具产物 `_compress.txt`；`CODE_REVIEW.md` 已随整改提交；`dist/`、`pixto-deploy.zip`（与根 `index.html` 完全重复）已删除，部署说明改为根目录 `DEPLOY.md`，需要交付包时现场 `Compress-Archive`。
- [ ] 色号卡选择（mard221/mard291）目前 UI 已提供下拉；如后端新增色号卡可动态读取（`getBeanPalettes`）。
- 已完成：浮动选区拖动 / Shift 扩大选区 / 选区翻转填充、拼装模式侧栏、右键菜单对齐、顶栏"打开"接受 PNG、选区操作改基于可见合成图（活动层为空也能移动/复制）、剪切仅作用于活动层、水印参数错位、粘贴默认位置、画布 API 不再轮询。
## 6. 关键文件与上下文锚点（Key Files & Anchors）
| 文件路径 | 状态 | 说明 |
|---------|------|------|
| `D:\开发\pixto\index.html` | 已生成（313,988 字节；`node build.js` 报 306.6KB；SHA1 `628CE0C42B43B93C84D06DAC32805F7A5BD13024`） | **最终交付物**，单文件，直接打开；重建 SHA1 与工作区一致（与 `src/` 同步） |
| `D:\开发\pixto\build.js` | 已完成 | 打包脚本；`#L5` 为模块求值顺序 `ORDER`，新增模块必须插入正确位置 |
| `D:\开发\pixto\src\api.js` | 已完成 | 小程序后端 API 封装；依赖 colors.js 的 COLOR_MAP/HEX_MAP/nearestColor，须排在 colors 之后 |
| `D:\开发\pixto\src\shared.js` | 已完成 | 跨视图共享的 storeRef / 文件工具，**排在 ORDER 最前** |
| `D:\开发\pixto\src\ui.js` | 已完成 | UI 运行时；`#L21` SVG 命名空间创建、`#L26` select 初始 value 修正 |
| `D:\开发\pixto\src\doc.js` | 已完成 | 文档模型 + 历史；`#L161` `historyCommitStroke`（笔画提交语义） |
| `D:\开发\pixto\src\state.js` | 已完成 | 纯函数状态层；`#L112` stroke 期间直写 present 的分支 |
| `D:\开发\pixto\src\canvas.js` | 已完成 | 画布渲染与交互；`#L273` `fitted` 首次自适应逻辑；API 挂在 `storeRef.api`（`setupCanvas` 内 `store.api = …`） |
| `D:\开发\pixto\src\colors.js` | 已完成 | 色卡、配色、图片转换、图纸码识别；`nearestLab` 供色号识别用 |
| `D:\开发\pixto\src\colorId.js` | 已完成 | 本地色号识别（flood fill + 主色 + Lab≤20），被 `dialogs.js` 的裁剪对话框使用；在 `build.js` ORDER 中排在 `doc.js` 之后 |
| `D:\开发\pixto\src\exporter.js` | 已完成 | 图纸 PNG 渲染、QR 编码、VOX 导出 |
| `D:\开发\pixto\src\icons.js` | 已完成 | SVG 图标集（依赖 ui.js 的 `h`，故 ui 必须排在 icons 前） |
| `D:\开发\pixto\src\dialogs.js` | 已完成 | 全部对话框 |
| `D:\开发\pixto\src\app.js` | 已完成 | 根视图与面板 |
| `D:\开发\pixto\src\main.js` | 已完成 | 入口、快捷键、自动保存 |
| `D:\开发\pixto\src\style.css` | 已完成 | 全部样式 |
| `D:\开发\pixto\test.js` | 可选 | Playwright 回归测试（19 项，含形状草稿/九宫格/双击填充/Dock 拖拽/1280 与手机布局/空选区复制/畸形工程回落），`npm test` / `node test.js`；需本机 Chrome，不要 `npx playwright install` |
| `D:\开发\pixto\CODE_REVIEW.md` | 已提交（37,979 字节） | 2026-12-06 代码审查报告（20 项 + 存疑点/通过项）；行号对应**修复前**快照，仅作整改依据 |
| `D:\开发\pixto\DEPLOY.md` | 已提交 | 部署说明（静态托管/Nginx/OSS、部署后自检、服务器侧证书阻塞、更新流程） |
| `D:\开发\pixto\ai-test.js` | 可选 | AI 链路浏览器端到端测试（真实服务器，**消耗 1 次生成次数**）：`node ai-test.js` |
| `D:\开发\pixto\node_modules\`、`package.json` | 保留 | 仅 Playwright 本地验证用，运行交付物不需要 |

- **模块求值顺序**（`build.js#L5`）：`shared → colors → api → doc → colorId → exporter → ui → icons → state → canvas → dialogs → app → main`。新增模块时必须满足依赖在前。
- **数据格式**：`{version:2, width, height, activeLayerId, layers:[{id,name,visible,locked,opacity,grid}], source?:{src,name,w,h}|null}`，空格为 `null`（JSON 中为 `""`）；`source.src` 必须是 `data:image/...` dataURL（最长边 1280 的 JPEG，约 100–250KB，计入 localStorage 配额）。
- **新增 state 字段（2026-12-08）**：`view:"grid"|"source"`、`focus:boolean`、`layerPreview:boolean`、`colorFilter:Set<id>|null`、`imgCrop:{rect,result,busy}|null`；只在内存中，不写入 prefs。
- **state 关键字段**：`history{past,present,future,pending}`、`zoom/panX/panY`、`selection`（二维 bool 数组）、`clipboard`、`exportOpts`、`importOpts`、`dialog{type,...}`、`contextMenu`、`confirm`、`toast`。
- **默认值**：文档 52×52，颜色 `H7`，色卡集 `colorLimit: "mard221"`（色号列表由 `s.beanPalettes` 驱动，`main.js` 启动时拉取），`SIZES = [16,26,29,32,39,52,58,64,78,104]`。
- **构建/运行**：`cd 'D:\开发\pixto'; node build.js` → 打开 `index.html`。无需 npm。
- **本地验证环境**：Chrome 在 `C:\Program Files\Google\Chrome\Application\chrome.exe`；Playwright 用 `chromium.launch({ channel: "chrome" })`，**不要** `npx playwright install`（下载超时 10 分钟未完成）。回归测试：`node test.js`（当前 19 项 ALL PASS）。

## 7. 风险与注意事项（Risks）
- `build.js` 的 `analyze()` 用正则解析 import/export，只支持单行 `import {...} from` / `import * as X from` / 顶层 `export`。写多行 import 或 `export default` 会抛错（已做防护，会直接报出文件名）。
- 源文件为 CRLF 行尾，`edit` 工具做多行精确匹配时可能失败；遇到时按行号用 PowerShell 或改用单行匹配。
- exporter.js 的品牌 logo 从 `img.alicdn.com` 加载，离线时静默回退为无 logo（不影响导出）。
- 测试时 localStorage 会残留上一轮文档，验证"新建/撤销"行为前需先 `localStorage.clear()` 再 reload，否则会误判。
- 回归测试就是 `test.js`（勿再重写）；`mobile-check.js` 是早期一次性探针，硬编码 Windows 路径与乱码选择器（编码损坏），**不要**并入 `test.js`，也不要当成回归依据。
- `CODE_REVIEW.md` 记录的是 2026-12-06（修复前）现场，其中的行号与函数位置已漂移，引用前先用 `Select-String` 核对当前行。

## 8. 验证方式（How to Verify）
1. 重新构建：`cd 'D:\开发\pixto'; node build.js`，应输出 `built ... index.html 276.6KB`；文件大小 288,255 字节。
2. 语法检查：`node -e "const m=require('fs').readFileSync('index.html','utf8');new Function(m.split('<script>')[1].split('</script>')[0]);console.log('ok')"`。
3. 浏览器打开 `index.html`，确认：网格居中且铺满画布区、缩放显示约 68%、工具栏与顶栏图标可见、色卡下拉显示"全色卡 221"。
4. 功能：按 B 拖动绘制 → 按颗数增加 → Ctrl+Z 归零 → Ctrl+Y 恢复；点左侧 Dock 的"图层"新建第 2 层；点"导出"→"下载图纸（PNG）"直接下载（已无预览框）。
5. 控制台（F12）应无报错；另跑 `node test.js` 应输出 `ALL PASS`（19 项，约 40s）。
6. AI 链路：顶栏"导入"→上传图片→"导入"（约 20~30s，扣 1 次）→编辑→头像菜单"保存云端"（重出图纸/海报）。可跑 `node ai-test.js` 自动验证（会耗 1 次）。

## 9. 续接指令（Resume Prompt）
> 把以下内容作为新对话的开场输入即可无缝续接：
> "请基于以下交接单继续任务，不要重复已完成的工作：<粘贴本交接单>"
>
> 接收方（新会话）应按"恢复模式（Handoff In）"执行：完整性检查 → 分级装载 →
> 锚点校验 → 差异确认 → 从第 5 节待办续接（优先：8K 导出真机验证、未跟踪文件清理、8-13 项原图相关功能）。
