// Regression smoke test (Playwright + system Chrome). Run: node test.js
const { chromium } = require("playwright");
const assert = require("assert");
const URL = "file:///D:/开发/pixto/index.html";

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(URL); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(600);

  const board = await page.locator("#board").boundingBox();
  const zoom = await page.evaluate(() => parseFloat(document.querySelector(".zoomctl .pct").textContent) / 100);
  const cs = zoom * 20;
  const pt = (x, y) => [board.x + (board.width - 52 * cs) / 2 + (x + .5) * cs, board.y + (board.height - 52 * cs) / 2 + (y + .5) * cs];
  const doc = () => page.evaluate(() => JSON.parse(localStorage.getItem("pixto.doc")));
  const count = async () => (await doc()).grid.flat().filter(Boolean).length;

  // 1. draw 3 beads
  for (const [x, y] of [[10, 10], [11, 10], [12, 10]]) { await page.mouse.move(...pt(x, y)); await page.mouse.down(); await page.mouse.up(); }
  await page.waitForTimeout(200);
  assert.strictEqual(await count(), 3, "drew 3");

  // 2. undo/redo (each click = one stroke = one history entry)
  await page.keyboard.press("Control+z"); await page.waitForTimeout(100);
  assert.strictEqual(await count(), 2, "undo -> 2");
  await page.keyboard.press("Control+y"); await page.waitForTimeout(100);
  assert.strictEqual(await count(), 3, "redo -> 3");

  // 3. layer add
  await page.locator(".pane-h .icon-btn[title='新建图层']").click(); await page.waitForTimeout(100);
  assert.strictEqual(await page.locator(".layer").count(), 2, "2 layers");
  await page.locator(".layer").last().click(); await page.waitForTimeout(100); // back to layer with beads

  // 4. contour select + arrow-move
  await page.keyboard.press("s"); await page.waitForTimeout(50);
  await page.mouse.click(...pt(11, 10)); await page.waitForTimeout(100);
  assert.ok(/选区 3 格/.test(await page.locator(".status").textContent()), "contour selected 3");
  await page.keyboard.press("ArrowRight"); await page.waitForTimeout(100);
  const row = (await doc()).grid[10].map((c, x) => c ? x : -1).filter(x => x >= 0);
  assert.deepStrictEqual(row, [11, 12, 13], "moved right: " + JSON.stringify(row));

  // 5. hide + delete layer
  await page.locator(".layer .icon-btn[title='隐藏']").first().click(); await page.waitForTimeout(100);
  await page.locator(".layer.on .tbtn", { hasText: "删除" }).click(); await page.waitForTimeout(100);
  assert.strictEqual(await page.locator(".layer").count(), 1, "back to 1 layer");

  // 6. export preview
  await page.locator(".tbtn.primary", { hasText: "导出" }).first().click(); await page.waitForTimeout(100);
  await page.locator(".dlg .tbtn", { hasText: "生成预览" }).click(); await page.waitForTimeout(1500);
  assert.ok(await page.locator(".dlg img").count(), "export preview img");
  await page.keyboard.press("Escape"); await page.waitForTimeout(100);

  // 7. new 26
  await page.locator(".tbtn", { hasText: "新建" }).first().click(); await page.waitForTimeout(100);
  await page.locator(".dlg .tbtn", { hasText: "26 × 26" }).click(); await page.waitForTimeout(200);
  assert.strictEqual((await doc()).width, 26, "new 26");

  // 8. assembly mode shows panel
  await page.locator(".tbtn", { hasText: "拼装" }).first().click(); await page.waitForTimeout(100);
  assert.strictEqual(await page.locator(".asm").count(), 1, "assembly panel");

  assert.deepStrictEqual(errors, [], "console errors: " + JSON.stringify(errors));
  console.log("ALL PASS");
  await browser.close();
})().catch(e => { console.error("FAIL", e); process.exit(1); });
