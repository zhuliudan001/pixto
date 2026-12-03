// Shared wiring between view modules (avoids app ↔ dialogs cycle)
export const storeRef = { get: () => null, set: () => {}, subscribe: () => () => {}, api: null };

export function openFile(accept, onFile) {
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = accept;
  if (/^image/.test(accept)) inp.setAttribute("capture", "environment"); // phone: offer camera
  inp.onchange = () => { if (inp.files[0]) onFile(inp.files[0]); };
  inp.click();
}
export function fileToDataUrl(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); }); }
export function downloadText(text, name, type = "application/json") {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
