import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export async function verifyConnectivity(browser, origin) {
  const kit = new URL("../tmp/studio-making-fixtures/", import.meta.url);
  const splitFile = fileURLToPath(new URL("01-分离的叶片.json", kit));
  const split = JSON.parse(await readFile(splitFile, "utf8")).pattern;
  const joined = JSON.parse(await readFile(new URL("02-连成一件的小橘子.json", kit), "utf8")).pattern;
  const bridge = joined.cells.flatMap((code, i) => split.cells[i] !== code ? [i] : []);
  assert.equal(bridge.length, 2);

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin);
    // Rasterize the actual detached-leaf kit to exercise PNG upload as well as project import.
    const png = await page.evaluate(pattern => {
      const canvas = document.createElement("canvas");
      canvas.width = pattern.width * 10;
      canvas.height = pattern.height * 10;
      const ctx = canvas.getContext("2d");
      const palette = new Map(pattern.palette.map(color => [color.code, color.hex]));
      pattern.cells.forEach((code, i) => {
        if (code === null) return;
        ctx.fillStyle = palette.get(code);
        ctx.fillRect(i % pattern.width * 10, Math.floor(i / pattern.width) * 10, 10, 10);
      });
      return canvas.toDataURL().split(",")[1];
    }, split);
    await page.locator(".studio-home input[type=file]").setInputFiles({
      name: "mandarin.png", mimeType: "image/png", buffer: Buffer.from(png, "base64"),
    });
    const preview = page.locator("#bead-preview");
    await preview.getByText("单件连通检查", { exact: true }).click();
    const splitMessage = "图案分为 2 个独立部件。";
    await preview.getByText(splitMessage, { exact: true }).waitFor();
    await preview.getByRole("img", { name: "部件分布图，高亮第 2 块" }).waitFor();
    await preview.getByRole("button", { name: "上一部件" }).click();
    await preview.getByRole("img", { name: "部件分布图，高亮第 1 块" }).waitFor();
    // A maker may keep both parts. The connectivity check must never block adopting that design.
    await preview.getByRole("button", { name: "使用当前方案", exact: true }).click();
    await page.getByRole("heading", { name: "编辑图纸", exact: true }).waitFor();

    await page.getByLabel("打开项目", { exact: true }).setInputFiles(splitFile);
    const editor = page.getByRole("region", { name: "图纸编辑工具" });
    await editor.getByText("单件连通检查", { exact: true }).click();
    await editor.getByText(splitMessage, { exact: true }).waitFor();
    const bridgeCode = joined.cells[bridge[0]];
    assert.ok(bridge.every(index => joined.cells[index] === bridgeCode));
    await page.locator(".palette-panel").getByRole("button", { name: new RegExp("^" + bridgeCode + "\\b") }).click();
    await editor.getByRole("button", { name: "在编辑画布中定位" }).click();
    const canvas = editor.locator(".bead-board canvas");
    assert.equal(await canvas.evaluate(el => el === document.activeElement), true);
    let cursor = split.cells.findIndex(code => code !== null);
    const row = index => Math.floor(index / split.width);
    const col = index => index % split.width;
    assert.match(await editor.locator(".editor-readout output").innerText(),
      new RegExp("第 " + (row(cursor) + 1) + " 行 · 第 " + (col(cursor) + 1) + " 列"));
    for (const index of bridge) {
      const dx = col(index) - col(cursor), dy = row(index) - row(cursor);
      for (let step = 0; step < Math.abs(dx); step++) await canvas.press(dx > 0 ? "ArrowRight" : "ArrowLeft");
      for (let step = 0; step < Math.abs(dy); step++) await canvas.press(dy > 0 ? "ArrowDown" : "ArrowUp");
      await canvas.press("Enter");
      cursor = index;
    }
    await editor.getByText("所有豆子上下左右相连，构成 1 个部件。", { exact: true }).waitFor();
    const [download] = await Promise.all([
      page.waitForEvent("download"), page.getByRole("button", { name: "备份项目", exact: true }).click(),
    ]);
    const repaired = JSON.parse(await readFile(await download.path(), "utf8")).pattern;
    assert.deepEqual(repaired.cells, joined.cells);
    for (const _ of bridge) await canvas.press("Control+z");
    await editor.getByText(splitMessage, { exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}
