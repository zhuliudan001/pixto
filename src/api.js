// 小程序后端 API：模拟登录 + AI 像素图（上传→提交→轮询→图纸→改后重出）
import { COLOR_MAP, HEX_MAP, nearestColor } from "./colors.js";

const BASE = "https://wq262.huaqingsoft.com/api";
const TOKEN_KEY = "pixto.apiToken";
let token = "";
try { token = localStorage.getItem(TOKEN_KEY) || ""; } catch {}
let me = null;

function hexToRgb(hex) { return { r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) }; }
function rgbToHex({ r, g, b }) { return "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join(""); }

async function call(path, { method = "GET", body, query, form } = {}) {
  let url = BASE + path;
  if (query) url += "?" + new URLSearchParams(query);
  const opt = { method, headers: {} };
  if (token) opt.headers.Authorization = "Bearer " + token;
  if (form) opt.body = form;
  else if (body !== undefined) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
  const res = await fetch(url, opt);
  const d = await res.json().catch(() => null);
  if (!res.ok || !d || d.code !== 200) {
    const e = new Error((d && d.message) || "请求失败 " + res.status);
    e.status = res.status;
    throw e;
  }
  return d;
}

function setToken(t) {
  token = t || "";
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {}
}

export function hasToken() { return !!token; }
export function currentUser() { return me; }

/** 模拟登录指定身份 */
export async function loginUserId(id) {
  const d = await call("/auth/mock-login", { query: { user_id: id } });
  setToken(d.token); me = d.user;
  return me;
}

/** 模拟登录（开发环境接口；线上未开放时抛错，页面仍可离线使用本地转换） */
export async function mockLogin(role = "user") {
  const d = await call("/auth/mock-login", { query: { role } });
  setToken(d.token); me = d.user;
  return me;
}

/** 启动登录：缓存 token 有效则复用；否则优先用有可用次数的测试账号（mock 新账号默认 count=0，无法提交 AI 任务） */
export async function ensureLogin() {
  if (token) {
    try { me = (await call("/auth/me")).data; return me; }
    catch (e) { if (e.status === 401) setToken(null); }
  }
  try {
    try {
      const users = (await call("/auth/mock-login/users")).data;
      const u = users.filter(x => x.count > 0).sort((a, b) => b.count - a.count)[0];
      if (u) return await loginUserId(u.id);
    } catch {}
    return await mockLogin("user");
  } catch { return null; }
}

export function refreshMe() { return call("/auth/me").then(d => (me = d.data)); }

/** dataURL → 上传图片，返回完整图片 URL（url 在顶层） */
export async function uploadImage(dataUrl, name) {
  const bin = atob(dataUrl.split(",")[1]);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const mime = (dataUrl.match(/^data:([^;]+);/) || [])[1] || "image/png";
  const form = new FormData();
  form.append("file", new Blob([arr], { type: mime }), name || "image.png");
  const d = await call("/upload/image", { method: "POST", form });
  return d.url;
}

// ---------- 色号卡 ----------
export async function getBeanPalettes() { return (await call("/bean-palettes")).data; }
export async function getPaletteColors(key) { return (await call("/bean-palette-colors", { query: { key } })).data; }

let serverColors = null, codeByLocal = null;
/** 全部服务器色号（所有色号卡合并），用于本地色号 ↔ 服务器色码映射，懒加载缓存 */
export async function allServerColors() {
  if (serverColors) return serverColors;
  const list = await getBeanPalettes();
  const raw = [];
  for (const p of list) {
    try { raw.push(...await getPaletteColors(p.key)); } catch {}
  }
  serverColors = raw.map(c => ({ ...c, rgb: hexToRgb(c.color) }));
  codeByLocal = null;
  return serverColors;
}

// ---------- AI 像素图 ----------
/** 提交生成任务（消耗 1 次）→ {uuid, status} */
export function submitPixelImage(body) { return call("/ai/pixel-image", { method: "POST", body }); }
export function getPixelImageStatus(uuid) { return call("/ai/pixel-image/status", { query: { uuid } }).then(d => d.data); }
export function getPixelImagePattern(uuid) { return call("/ai/pixel-image/pattern", { query: { uuid } }).then(d => d.data); }
/** 保存改动 cells: [[row, col, code|""], ...] ≤20000/次 → {revision, changed, colors} */
export function savePatternEdit(uuid, cells) { return call("/ai/pixel-image/pattern/edit", { method: "POST", body: { uuid, cells } }).then(d => d.data); }
/** 重出图纸（含海报）→ {marked_image, poster, poster_updated} */
export function renderPattern(uuid) { return call("/ai/pixel-image/pattern/render", { method: "POST", body: { uuid, poster: 1 } }).then(d => d.data); }

/** 服务器图纸矩阵（色码）→ 本地色号 grid，并给出 任务色码→本地色号 映射 */
export function matrixToLocal(matrix, colors) {
  const byServer = new Map(), byLocal = new Map();
  const rgbOf = code => {
    const c = (colors || []).find(x => x.code === code);
    return c ? hexToRgb(c.color) : null;
  };
  const grid = matrix.map(row => row.map(code => {
    if (!code) return null;
    let id = byServer.get(code);
    if (id === undefined) {
      const local = COLOR_MAP.get(code);
      const rgb = rgbOf(code);
      if (local) id = local.id;
      else if (rgb) id = HEX_MAP.get(rgbToHex(rgb).toUpperCase()) || nearestColor(rgb, null, false).id;
      else id = null;
      byServer.set(code, id);
      if (id) byLocal.set(id, code);
    }
    return id;
  }));
  return { grid, byLocal };
}

/** 本地色号 → 服务器色码（精确色值匹配，其次 RGB 最近似） */
export async function localToCode(id) {
  const colors = await allServerColors();
  if (!colors.length) return id;
  if (!codeByLocal) {
    codeByLocal = new Map();
    for (const c of colors) {
      const lid = HEX_MAP.get(c.color.toUpperCase()) || nearestColor(c.rgb, null, false).id;
      if (lid && !codeByLocal.has(lid)) codeByLocal.set(lid, c.code);
    }
  }
  if (!codeByLocal.has(id)) {
    const rgb = COLOR_MAP.get(id)?.rgb;
    if (rgb) {
      let best = null, bd = Infinity;
      for (const c of colors) { const d = (c.rgb.r - rgb.r) ** 2 + (c.rgb.g - rgb.g) ** 2 + (c.rgb.b - rgb.b) ** 2; if (d < bd) { bd = d; best = c.code; } }
      codeByLocal.set(id, best);
    }
  }
  return codeByLocal.get(id) || id;
}
