# 部署说明（美旗星拼豆 · 离线版）

## 产物
- `index.html`：**单文件**（317,731 字节，SHA1 `B7AD7D79C2DB1362B9DE2050D4F1B78582DCCD5D`），CSS/JS/logo 全部内联，无任何本地外部资源，双击即可运行。
- 除后端 API `https://wq262.huaqingsoft.com/api` 外无其他网络依赖（AI 导入/云端保存时才发请求；断网时编辑器本体照常可用）。

## 部署方式（任选其一）

**1. 任意静态托管（推荐）**
把 `index.html` 上传到站点根目录或任意子目录，入口即 `https://域名/index.html`（很多平台默认首页就是 index.html，可直接用目录地址访问）。
文件名必须保持 `index.html`，服务器返回 `Content-Type: text/html` 即可（`<meta charset="UTF-8">` 已内置，无需配置编码）。

**2. Nginx**
```nginx
server {
  listen 443 ssl;
  server_name pixto.example.com;
  root /var/www/pixto;
  index index.html;
  location = /index.html { add_header Cache-Control "no-cache"; }
}
```
把 `index.html` 放到 `/var/www/pixto/`。建议 `no-cache`：改版后用户直接拿到新文件，无需文件名哈希。

**3. 对象存储（OSS/COS/S3）**
上传 `index.html` → 设为公共读 → 开启静态网站托管、默认首页 `index.html`。

## 前端配置项
- 后端地址硬编码在 `src/api.js:4`：`const BASE = "https://wq262.huaqingsoft.com/api";`
  换环境时改这一行，再 `node build.js` 重新生成 `index.html` 上传即可。
- 跨域：该后端已返回 `Access-Control-Allow-Origin: *`，同域/跨域部署都能直连；换其他后端需放行本站 Origin 与 `Authorization` 头。

## 部署后自检（约 1 分钟）
1. 打开页面 → 色卡下拉显示「MARD 221 色 / MARD 291 色」，色板 221 格（如显示"全色卡"离线兜底说明 API 未取到）。
2. 顶栏右侧出现「剩 N 次」（当前服务器 1123 次），说明模拟登录成功。
3. 按 `B` 画一颗珠子 → `Ctrl+Z` / `Ctrl+Y` 正常。
4. 「导出」→「导出」→ 下载 `mard-52x52-chart.png`。
5. F12 控制台无报错。

## 已知问题（服务器侧，与前端打包无关）
- **`wq262cdn.huaqingsoft.com` 证书已于 2026-12-07 23:59 GMT 过期**（`CERT_HAS_EXPIRED`，证书主体 `*.huaqingsoft.com`，签发 GoGetSSL）。所有 CDN 图片（用户头像、上传图、AI 图纸/海报）在浏览器里都会 `ERR_CERT_DATE_INVALID` 加载失败 → **AI 导入当前不可用**。需运维续期证书，前端无法绕过（换 http 会被 https 页面的混合内容拦截）。
- `POST/GET /auth/mock-login` 只在后端 local 环境开放。当前 wq262 环境可用；若后端切到正式环境，页面会显示「未登录」，AI 功能需接微信扫码 SSO。
- 未做 Chrome/Safari 以外的兼容性验证；Playwright 回归（`node test.js`）与部署态 HTTP 探针均通过。

## 数据与隐私
- 图纸与偏好只存浏览器 `localStorage`：`pixto.doc`（当前文档）、`pixto.prefs`（视图选项）、`pixto.apiToken`（登录态）。换域名/清缓存即丢失，重要作品请用「导出工程 JSON」备份。
- 只有点「导入（AI）」会上传图片并消耗生成次数；「保存云端」会把改动回传后端重出图纸。

## 更新流程
```powershell
cd 'D:\开发\pixto'
node build.js        # 生成 index.html（317,731 字节）
node test.js         # 19 项回归，应输出 ALL PASS
# 上传 index.html 覆盖线上文件
```

需要交付压缩包时现场打包（不入库）：
```powershell
Compress-Archive -Path index.html,DEPLOY.md -DestinationPath pixto-deploy.zip -Force
```

## 仓库文件
- `index.html` — 交付物（由 `src/` 构建，勿手改）
- `DEPLOY.md` — 本文件
- `src/` + `build.js` — 源码与零依赖打包器
- `test.js` / `ai-test.js` — Playwright 回归 / AI 链路测试（后者消耗 1 次生成次数）
- `HANDOFF.md` — 交接单；`CODE_REVIEW.md` — 代码审查报告
