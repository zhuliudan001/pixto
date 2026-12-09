// Regression smoke test (Playwright + system Chrome). Run: node test.js
const { chromium } = require("playwright");
const assert = require("assert");
const path = require("path");
const URL = "file:///" + path.resolve(__dirname, "index.html").replace(/\\/g, "/");

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  const watch = (p, tag) => { p.on("pageerror", e => errors.push(tag + e.message)); p.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(tag + m.text()); }); };
  watch(page, "");
  await page.goto(URL); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(600);

  const board = await page.locator("#board").boundingBox();
  const zoom = await page.evaluate(() => parseFloat(document.querySelector(".zoomctl .pct").textContent) / 100);
  const cs = zoom * 20;
  const pt = (x, y) => [board.x + (board.width - 52 * cs) / 2 + (x + .5) * cs, board.y + (board.height - 52 * cs) / 2 + (y + .5) * cs];
  const doc = () => page.evaluate(() => JSON.parse(localStorage.getItem("pixto.doc")));
  const count = async () => (await doc()).grid.flat().filter(Boolean).length;
  const openLayers = async () => { if (!(await page.locator(".layer-card .layer").count())) { await page.locator('.vc[title="图层"]').click(); await page.waitForTimeout(120); } };
  const penMenu = async label => { await page.locator('.rail button[title="画笔 (B)"]').click({ button: "right" }); await page.waitForTimeout(120); await page.locator(".ctx button", { hasText: label }).click(); await page.waitForTimeout(100); };

  // 1. draw 3 beads
  for (const [x, y] of [[10, 10], [11, 10], [12, 10]]) { await page.mouse.move(...pt(x, y)); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(60); }
  await page.waitForTimeout(200);
  assert.strictEqual(await count(), 3, "drew 3");

  // 2. undo/redo (each click = one stroke = one history entry)
  await page.keyboard.press("Control+z"); await page.waitForTimeout(100);
  assert.strictEqual(await count(), 2, "undo -> 2");
  await page.keyboard.press("Control+y"); await page.waitForTimeout(100);
  assert.strictEqual(await count(), 3, "redo -> 3");

  // 3. layer card: add a layer
  await openLayers();
  await page.locator('.layer-card .icon-btn[title="新建图层"]').click(); await page.waitForTimeout(100);
  assert.strictEqual(await page.locator(".layer-card .layer").count(), 2, "2 layers");
  await page.locator(".layer-card .layer").last().click(); await page.waitForTimeout(100); // back to layer with beads

  // 4. outline select (M) + selection bar + arrow-move
  await page.keyboard.press("m"); await page.waitForTimeout(50);
  await page.mouse.click(...pt(11, 10)); await page.waitForTimeout(120);
  assert.ok(/\[色号 H7\] · 3颗/.test(await page.locator(".fbar").textContent()), "selection bar shows 3 beads");
  await page.keyboard.press("ArrowRight"); await page.waitForTimeout(100);
  const row = (await doc()).grid[10].map((c, x) => c ? x : -1).filter(x => x >= 0);
  assert.deepStrictEqual(row, [11, 12, 13], "moved right: " + JSON.stringify(row));
  await page.keyboard.press("Escape"); await page.waitForTimeout(80); // deselect

  // 5. delete the empty second layer (keep the one with beads)
  await openLayers();
  await page.locator(".layer-card .layer").first().click(); await page.waitForTimeout(100);
  await page.locator('.layer-card .layer.on .tbtn', { hasText: "删除" }).click(); await page.waitForTimeout(100);
  assert.strictEqual(await page.locator(".layer-card .layer").count(), 1, "back to 1 layer");

  // 6. export dialog has no preview box; export downloads a PNG
  await page.locator(".tbtn.primary", { hasText: "导出" }).first().click(); await page.waitForTimeout(100);
  assert.strictEqual(await page.locator(".dlg .prev").count(), 0, "export: no preview box");
  assert.strictEqual(await page.locator(".dlg .tbtn", { hasText: "生成预览" }).count(), 0, "export: no preview button");
  assert.ok(await page.locator(".dlg .tbtn.primary", { hasText: "导出" }).isEnabled(), "export button enabled");
  await page.keyboard.press("Escape"); await page.waitForTimeout(100);

  // 7. new 26×26 from the top-bar button; template card follows
  await page.locator(".topbar .tbtn", { hasText: "新建" }).click(); await page.waitForTimeout(120);
  await page.locator(".dlg .tbtn", { hasText: "26 × 26" }).click(); await page.waitForTimeout(250);
  assert.strictEqual((await doc()).width, 26, "new 26");
  assert.strictEqual(await page.locator(".tcard input").first().inputValue(), "26", "template card width");
  const cs26 = parseFloat(await page.locator(".zoomctl .pct").textContent()) / 100 * 20;
  const pt26 = (x, y) => [board.x + (board.width - 26 * cs26) / 2 + (x + .5) * cs26, board.y + (board.height - 26 * cs26) / 2 + (y + .5) * cs26];

  // 8. assembly mode shows the progress panel, back to design
  await page.locator(".zoomctl .mode").click(); await page.waitForTimeout(120);
  assert.strictEqual(await page.locator(".asm").count(), 1, "assembly panel");
  await page.locator(".zoomctl .mode").click(); await page.waitForTimeout(120);

  // 9. delete-color tool removes every bead of that colour across layers
  await page.keyboard.press("b"); await page.waitForTimeout(50);
  for (const [x, y] of [[3, 3], [4, 4], [6, 6]]) { await page.mouse.click(...pt26(x, y)); await page.waitForTimeout(80); }
  await openLayers();
  await page.locator('.layer-card .icon-btn[title="新建图层"]').click(); await page.waitForTimeout(100);
  for (const [x, y] of [[7, 7], [8, 8]]) { await page.mouse.click(...pt26(x, y)); await page.waitForTimeout(80); }
  assert.strictEqual((await doc()).layers.length, 2, "2 layers");
  await page.keyboard.press("d"); await page.waitForTimeout(50);
  await page.mouse.click(...pt26(7, 7)); await page.waitForTimeout(80);
  assert.strictEqual(await count(), 0, "delete-color removed all beads");
  assert.ok(/已删除全部/.test(await page.evaluate(() => document.querySelector(".toast")?.textContent || "")), "toast shown");
  await page.waitForTimeout(2800);
  assert.strictEqual(await page.locator(".toast").count(), 0, "toast auto-dismiss");

  // 10. painting stays on the active layer; cut clears only the active layer
  await page.keyboard.press("b"); await page.waitForTimeout(50);
  for (const [x, y] of [[3, 3], [4, 3], [5, 3]]) { await page.mouse.click(...pt26(x, y)); await page.waitForTimeout(60); }
  const activeId = await page.evaluate(() => JSON.parse(localStorage.getItem("pixto.doc")).activeLayerId), l2 = (await doc()).layers.findIndex(l => l.id === activeId);
  assert.strictEqual((await doc()).layers[l2].grid.flat().filter(Boolean).length, 3, "3 beads on active layer");
  assert.strictEqual((await doc()).layers[1 - l2].grid.flat().filter(Boolean).length, 0, "nothing painted on the other layer");
  await page.keyboard.press("m"); await page.mouse.click(...pt26(4, 3)); await page.waitForTimeout(80);
  await page.locator(".fbar button", { hasText: "剪切" }).click(); await page.waitForTimeout(100);
  assert.strictEqual(await count(), 0, "cut removed the 3 beads");
  assert.strictEqual((await doc()).layers.length, 2, "still 2 layers after cut");

  // 11. empty selection copy does not throw
  await page.keyboard.press("Escape"); await page.waitForTimeout(80);
  await page.keyboard.press("Control+c"); await page.waitForTimeout(80);

  // 12. malformed project data falls back safely on reload (no crash)
  await page.evaluate(() => localStorage.setItem("pixto.doc", JSON.stringify({ version: 2, width: 10, height: 10, layers: [{ id: "a", name: "x", grid: [] }] })));
  await page.reload(); await page.waitForTimeout(600);
  assert.strictEqual(await page.locator(".tcard input").first().inputValue(), "52", "malformed doc -> fallback 52x52");

  // 13. shape tools wait for the shape bar: Enter commits a hollow rect, Esc cancels
  await page.keyboard.press("b"); await penMenu("矩形");
  const before = await count();
  await page.mouse.move(...pt(20, 20)); await page.mouse.down(); await page.mouse.move(...pt(25, 24), { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(150);
  assert.strictEqual(await count(), before, "shape waits for confirm");
  assert.ok(/空心/.test(await page.locator(".fbar").textContent()), "shape bar shown");
  await page.keyboard.press("Enter"); await page.waitForTimeout(150);
  assert.strictEqual(await count(), before + 18, "hollow 6x5 rect = 18 beads, got " + (await count() - before));
  await page.mouse.move(...pt(30, 30)); await page.mouse.down(); await page.mouse.move(...pt(33, 33), { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(120);
  await page.keyboard.press("Escape"); await page.waitForTimeout(120);
  assert.strictEqual(await page.locator(".fbar").count(), 0, "Esc cancels the draft");
  assert.strictEqual(await count(), before + 18, "cancelled shape drew nothing");
  await penMenu("自由画笔");

  // 14. pen long-press opens the 3×3 similar-colour grid; picking recolours the brush
  await page.mouse.move(...pt(20, 20)); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up(); await page.waitForTimeout(200);
  assert.strictEqual(await page.locator(".cgrid .cg-sw").count(), 9, "3x3 colour grid");
  const pick = (await page.locator(".cgrid .cg-sw").nth(1).textContent()).trim();
  await page.locator(".cgrid .cg-sw").nth(1).click(); await page.waitForTimeout(120);
  assert.strictEqual(await page.locator(".cgrid").count(), 0, "grid closes after pick");
  assert.strictEqual((await page.locator(".pb-cur b").textContent()).trim(), pick, "current colour = picked");

  // 15. double-click on a bead fills its connected region with the current colour
  await page.mouse.dblclick(...pt(20, 20)); await page.waitForTimeout(200);
  const flat = (await doc()).grid.flat().filter(Boolean);
  assert.strictEqual(flat.length, before + 18, "double-click fill keeps the bead count");
  assert.ok(!flat.includes("H7") && flat.every(c => c === pick), "region recoloured: " + JSON.stringify([...new Set(flat)]));

  // 16. at 1280 the top bar still fits; view cards toggle the layer card
  const page2 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  watch(page2, "p2:");
  await page2.goto(URL); await page2.evaluate(() => localStorage.clear()); await page2.reload(); await page2.waitForTimeout(600);
  const exportBtn = page2.locator(".topbar .tbtn.primary", { hasText: "导出" }).first();
  const eb = await exportBtn.boundingBox();
  assert.ok(eb && eb.x >= 0 && eb.x + eb.width <= 1281, "export button within 1280 viewport");
  assert.ok(await page2.evaluate(() => getComputedStyle(document.querySelector('.topbar .tbtn[title="导入图片"] span')).display !== "none"), "topbar labels visible at 1280");
  await exportBtn.click(); await page2.waitForTimeout(150);
  assert.ok(await page2.locator(".dlg").count(), "export dialog opens at 1280");
  await page2.keyboard.press("Escape"); await page2.waitForTimeout(100);
  await page2.locator('.vc[title="图层"]').click(); await page2.waitForTimeout(150);
  assert.strictEqual(await page2.locator(".layer-card").count(), 1, "layer card opens");
  await page2.locator('.vc[title="图层"]').click(); await page2.waitForTimeout(150);
  assert.strictEqual(await page2.locator(".layer-card").count(), 0, "layer card closes");
  await page2.close();

  // 17. layer card drags float; double-click on its header re-docks
  await openLayers();
  const dh = page.locator(".layer-card .dock-h");
  const hb = await dh.boundingBox();
  await page.mouse.move(hb.x + 80, hb.y + 12);
  await page.mouse.down();
  await page.mouse.move(hb.x - 300, hb.y + 260, { steps: 10 });
  await page.mouse.up(); await page.waitForTimeout(150);
  assert.ok(await page.locator(".layer-card.floating").count(), "layer card floats after drag");
  await dh.dblclick(); await page.waitForTimeout(150);
  assert.strictEqual(await page.locator(".layer-card.floating").count(), 0, "double-click re-docks");

  // 18. import dialog only offers AI pixel art; import/export adjacent
  const impBtn = page.locator('.topbar .tbtn[title="导入图片"]');
  const expBtn = page.locator(".topbar .tbtn.primary", { hasText: "导出" }).first();
  const ib = await impBtn.boundingBox(), xb = await expBtn.boundingBox();
  assert.ok(ib && xb && ib.x + ib.width <= xb.x && xb.x - (ib.x + ib.width) < 12, "import/export adjacent");
  await impBtn.click(); await page.waitForTimeout(200);
  assert.strictEqual(await page.locator(".dlg .prev").count(), 0, "import: no preview box");
  assert.strictEqual(await page.locator(".dlg").getByText("转换模式").count(), 0, "no mode selector");
  assert.strictEqual(await page.locator(".dlg button", { hasText: "转换预览" }).count(), 0, "no preview button");
  assert.ok(await page.locator(".dlg").getByText("当前仅支持 AI 像素图", { exact: false }).count(), "AI-only note");
  await page.keyboard.press("Escape"); await page.waitForTimeout(100);

  // 19. phone layout: bottom tool rail, floating cards, account menu
  const pm = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  watch(pm, "m:");
  await pm.goto(URL); await pm.waitForTimeout(700);
  const rb = await pm.locator(".rail").boundingBox(), sb = await pm.locator(".mob-size").boundingBox();
  assert.ok(rb && rb.y > 700 && rb.width > 380, "tool rail docked at the bottom");
  assert.ok(sb && sb.x >= 0 && sb.x + sb.width <= 390, "size card fits the phone width");
  assert.strictEqual(await pm.locator(".mob-view .mv-ic").count(), 5, "5 view toggles");
  assert.ok(await pm.locator(".side.open").count(), "colour sheet open by default");
  await pm.locator(".avatar").click(); await pm.waitForTimeout(150);
  assert.ok(await pm.locator(".umenu button", { hasText: "新建图纸" }).count(), "account menu on phone");
  assert.strictEqual(await pm.evaluate(() => getComputedStyle(document.querySelector(".navacts")).display), "none", "nav actions hidden on phone");
  await pm.close();

  assert.deepStrictEqual(errors, [], "console errors: " + JSON.stringify(errors));
  console.log("ALL PASS");
  await browser.close();
})();
