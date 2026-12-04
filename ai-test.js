// 浏览器端到端 AI 链路测试（消耗服务器 1 次数）：node ai-test.js
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });

  await page.goto("file:///D:/%E5%BC%80%E5%8F%91/pixto/index.html");
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  // 打开导入对话框，选 AI 模式，上传图片
  await page.getByRole("button", { name: "导入图片" }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByText("点击选择或拖拽图片到此处").click(),
  ]);
  await chooser.setFiles("ai-test.png");
  await page.getByRole("button", { name: "AI 像素图" }).click();

  // 转换预览（真实服务器生成，约 20s）
  await page.getByRole("button", { name: "转换预览" }).click();
  await page.waitForSelector(".prev img", { timeout: 150000 });

  // 导入 → 对话框关闭，画布有内容
  await page.getByRole("button", { name: "导入", exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll(".dlg").length === 0, null, { timeout: 10000 });
  await page.waitForFunction(() => document.body.innerText.includes("保存云端"), null, { timeout: 5000 });

  // 保存云端（无改动时应提示无需保存）
  await page.getByRole("button", { name: "保存云端" }).click();
  await page.waitForFunction(() => document.body.innerText.includes("无需保存"), null, { timeout: 30000 });

  // 擦掉中间一格再保存（验证 edit+render 链路，不消耗生成次数）
  await page.keyboard.press("e");
  const box = await page.locator("#board").boundingBox();
  await page.mouse.click(box.x + box.width / 2 + 8, box.y + box.height / 2 + 8);
  await page.getByRole("button", { name: "保存云端" }).click();
  await page.waitForFunction(() => document.body.innerText.includes("已保存"), null, { timeout: 40000 });

  console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "AI E2E ALL PASS");
  await browser.close();
  if (errors.length) process.exit(1);
})().catch(e => { console.error("FAIL:", e.message); process.exit(1); });
