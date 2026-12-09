// Build: bundle ES modules into a single index.html (no dependencies).
// Each module becomes an IIFE returning its exports, so top-level names never collide.
const fs = require("fs"), path = require("path");
const ROOT = __dirname, SRC = path.join(ROOT, "src");
const ORDER = ["shared.js", "colors.js", "api.js", "doc.js", "colorId.js", "exporter.js", "ui.js", "icons.js", "state.js", "canvas.js", "dialogs.js", "app.js", "main.js"];
// Assets referenced from JS as "asset:name" are inlined as data URLs (the page runs from file://, where separate files are blocked).
const ASSETS = { logo: "public/logo.png" };
const assetData = Object.fromEntries(Object.entries(ASSETS).map(([k, f]) => [k, "data:image/png;base64," + fs.readFileSync(path.join(ROOT, f)).toString("base64")]));

function analyze(code) {
  const names = new Set(), deps = new Map(); // local name -> { ns, target } or { named, target }
  for (const m of code.matchAll(/^import\s+\*\s+as\s+(\w+)\s+from\s+["']\.\/([^"']+)["'];?\s*$/gm)) { deps.set(m[1], { ns: true, target: m[2] }); names.add(m[1]); }
  for (const m of code.matchAll(/^import\s*\{([^}]*)\}\s*from\s+["']\.\/([^"']+)["'];?\s*$/gm))
    m[1].split(",").map(s => s.trim()).filter(Boolean).forEach(s => { const [orig, alias] = s.split(/\s+as\s+/); deps.set(alias || orig, { named: orig, target: m[2] }); names.add(alias || orig); });
  const exportsList = new Set();
  for (const m of code.matchAll(/^export\s+(?:async\s+)?(?:const|let|var|function|class)\s+(\w+)/gm)) exportsList.add(m[1]);
  for (const m of code.matchAll(/^export\s*\{([^}]*)\}/gm)) m[1].split(",").map(s => s.trim()).filter(Boolean).forEach(s => exportsList.add(s.split(/\s+as\s+/).pop()));
  return { names, deps, exportsList };
}

const mods = ORDER.map(file => {
  const raw = fs.readFileSync(path.join(SRC, file), "utf8");
  const info = analyze(raw);
  let body = raw;
  body = body.replace(/"asset:([\w-]+)"/g, (_, k) => { if (!assetData[k]) throw new Error("unknown asset " + k); return JSON.stringify(assetData[k]); });
  body = body.replace(/^import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "");
  body = body.replace(/^export\s+(?=(const|let|var|function|class|async function)\b)/gm, "");
  body = body.replace(/^export\s*\{[^}]*\};?\s*$/gm, "");
  if (/^\s*(import|export)\s/m.test(body)) throw new Error("Unhandled module syntax in " + file + ":\n" + body.match(/^\s*(import|export)\s.*$/m)[0]);
  return { file, body, ...info };
});

// module variable names in bundle
const modVar = Object.fromEntries(ORDER.map((f, i) => [f, "__m" + i]));

const parts = mods.map((m, i) => {
  const args = [], params = [];
  for (const [local, d] of m.deps) {
    const targetVar = modVar[d.target];
    if (!targetVar) throw new Error(`unknown import ${d.target} in ${m.file}`);
    args.push(d.ns ? targetVar : `${targetVar}.${d.named}`);
    params.push(local);
  }
  const exp = [...m.exportsList];
  // exported names must be in scope inside the IIFE: if a dep has the same local name as an export, the param shadows it (same as ESM).
  return `// ===== ${m.file} =====\nconst ${modVar[m.file]} = (function (${params.join(", ")}) {\n${m.body}\nreturn { ${exp.join(", ")} };\n})(${args.join(", ")});`;
});
const js = parts.join("\n\n");
const css = fs.readFileSync(path.join(SRC, "style.css"), "utf8");

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>美旗星拼豆 · 离线版</title>
<style>
${css}
</style>
</head>
<body>
<div id="root"></div>
<script>
"use strict";
${js}
</script>
</body>
</html>
`;
const out = path.join(ROOT, "index.html");
fs.writeFileSync(out, html);
console.log("built", out, (html.length / 1024).toFixed(1) + "KB");
