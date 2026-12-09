// Minimal reactive UI runtime: h() + keyed DOM diff + global store. Replaces React for this app.
export function h(tag, props, ...children) {
  const el = { tag, props: props || {}, children: [], key: null, _el: null };
  if (props) {
    if (props.key !== undefined) { el.key = props.key; delete props.key; }
    if (props.innerHTML !== undefined) { el.innerHTML = props.innerHTML; delete props.innerHTML; }
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === true) continue;
    el.children.push(typeof c === "object" ? c : { tag: "#text", text: String(c), key: null, _el: null });
  }
  return el;
}

const isText = v => v.tag === "#text";
const SVG_TAGS = new Set(["svg", "path", "rect", "circle", "line", "polyline", "polygon", "g", "defs", "use", "text", "image"]);
const SAME = (a, b) => a.tag === b.tag && a.key === b.key;

function createEl(v) {
  if (isText(v)) { v._el = document.createTextNode(v.text); return v._el; }
  const el = v.tag === "svg" || SVG_TAGS.has(v.tag) ? document.createElementNS("http://www.w3.org/2000/svg", v.tag) : document.createElement(v.tag);
  v._el = el;
  applyProps(el, v.props, {});
  for (const c of v.children) el.appendChild(createEl(c));
  if (v.innerHTML) el.innerHTML = v.innerHTML;
  if (v.props.value !== undefined && (v.tag === "select" || v.tag === "option")) el.value = v.props.value;
  return el;
}

function applyProps(el, next, prev) {
  for (const k in prev) if (!(k in next)) {
    if (k.startsWith("on") && typeof prev[k] === "function") el.removeEventListener(k.slice(2).toLowerCase(), prev[k]);
    else if (k === "style") el.removeAttribute("style");
    else if (k === "class") el.setAttribute("class", "");
    else el.removeAttribute(k);
  }
  for (const k in next) {
    const nv = next[k], pv = prev[k];
    if (nv === pv) continue;
    if (k.startsWith("on") && typeof nv === "function") {
      if (typeof pv === "function") el.removeEventListener(k.slice(2).toLowerCase(), pv);
      el.addEventListener(k.slice(2).toLowerCase(), nv);
    } else if (k === "style") { if (typeof nv === "string") el.style.cssText = nv; else Object.assign(el.style, nv); }
    else if (k === "class") el.setAttribute("class", nv || "");
    else if (k === "value") { const s = nv == null ? "" : String(nv); if (el.value !== s) el.value = s; }
    else if (k === "checked") el.checked = !!nv;
    else if (k === "disabled") el.disabled = !!nv;
    else if (k === "ref") { if (typeof nv === "function") nv(el); else if (nv && typeof nv === "object") nv.current = el; }
    else if (nv === false || nv === null || nv === undefined) el.removeAttribute(k);
    else el.setAttribute(k, nv === true ? "" : nv);
  }
}

function patch(container, oldV, newV) {
  if (!oldV) { container.appendChild(createEl(newV)); return newV; }
  if (!newV) { oldV._el && oldV._el.parentNode === container && container.removeChild(oldV._el); return null; }
  if (isText(oldV) || isText(newV)) {
    if (isText(oldV) && isText(newV)) { if (oldV.text !== newV.text) oldV._el.nodeValue = newV.text; newV._el = oldV._el; return newV; }
    const el = createEl(newV); container.replaceChild(el, oldV._el); return newV;
  }
  if (!SAME(oldV, newV)) { const el = createEl(newV); container.replaceChild(el, oldV._el); return newV; }
  const el = oldV._el; newV._el = el;
  applyProps(el, newV.props, oldV.props);
  if (newV.innerHTML !== undefined && newV.innerHTML !== oldV.innerHTML) el.innerHTML = newV.innerHTML;
  patchChildren(el, oldV.children, newV.children);
  return newV;
}

function patchChildren(el, oldCh, newCh) {
  // Build keyed lookup for old children that remain
  const oldKeyed = new Map();
  for (const c of oldCh) if (c.key !== null) oldKeyed.set(c.key, c);
  const used = new Set();
  let lastPlaced = null;
  for (let i = 0; i < newCh.length; i++) {
    const nc = newCh[i];
    let matched = null;
    if (nc.key !== null && oldKeyed.has(nc.key)) { matched = oldKeyed.get(nc.key); used.add(matched); }
    else { for (let j = i; j < oldCh.length; j++) { const oc = oldCh[j]; if (oc.key === null && oc.tag === nc.tag && !used.has(oc)) { matched = oc; used.add(oc); break; } } }
    if (matched) {
      const updated = patch(el, matched, nc);
      // ensure order: move updated node right after lastPlaced (or at the correct position)
      const refNode = lastPlaced ? lastPlaced._el.nextSibling : el.firstChild;
      if (refNode !== updated._el) el.insertBefore(updated._el, refNode);
      lastPlaced = updated;
    } else {
      const created = createEl(nc);
      const refNode = lastPlaced ? lastPlaced._el.nextSibling : el.firstChild;
      el.insertBefore(created, refNode);
      lastPlaced = nc;
    }
  }
  for (const c of oldCh) if (!used.has(c) && c._el && c._el.parentNode === el) el.removeChild(c._el);
}

// ---------- global store + render loop ----------
let state, listeners = new Set(), renderFn = null, container = null, rootVNode = null, scheduled = false;

export function createStore(initial) { state = initial; return { get: () => state, set, update, subscribe }; }
function set(patch) {
  const next = typeof patch === "function" ? patch(state) : Object.assign({}, state, patch);
  if (next === state) return;
  state = next;
  scheduleRender();
}
function update(fn) { set(fn(state)); }
function scheduleRender() {
  if (scheduled) return; scheduled = true;
  requestAnimationFrame(() => { scheduled = false; renderFn && doRender(); });
}
function doRender() {
  const newTree = renderFn(state);
  if (!rootVNode) { rootVNode = newTree; container.innerHTML = ""; container.appendChild(createEl(newTree)); }
  else rootVNode = patch(container, rootVNode, newTree);
  listeners.forEach(fn => fn(state));
}

export function render(Root, el) { container = el; renderFn = Root; doRender(); }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
