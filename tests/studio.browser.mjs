import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { verifyConnectivity } from "./connectivity.browser.mjs";
import { verifyLargePreviews } from "./large-preview.browser.mjs";
const { chromium } = createRequire(new URL("../frontend/package.json", import.meta.url))("playwright");

const origin = process.argv[2] || "http://127.0.0.1:8765";
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
try {
  // A new browser profile exercises first use without touching the user's drafts.
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const button = name => page.getByRole("button", { name, exact: true });
  const guide = () => button("逐颗制作").click();
  const hasMarks = n => page.waitForFunction(count =>
    document.querySelectorAll(".making-cell.done").length === count, n);

  await page.goto(origin);
  await button("色号图纸").click();
  const chart = page.getByRole("img", { name: "丹游锦鲤的逐格色号图纸" });
  await chart.waitFor();
  const pixels = () => chart.evaluate(canvas => canvas.toDataURL());
  const originalChart = await pixels();
  const highlight = page.getByRole("button", { name: /^高亮 \S+$/ }).first();
  const firstCode = (await highlight.getAttribute("aria-label")).slice(3);
  await highlight.click();
  assert.equal(await highlight.getAttribute("aria-pressed"), "true");
  assert.notEqual(await pixels(), originalChart);
  const amount = await page.getByRole("status").filter({ hasText: firstCode }).innerText();
  await highlight.click();
  assert.equal(await highlight.getAttribute("aria-pressed"), "false");
  assert.equal(await pixels(), originalChart);
  await button("成品效果").click();
  await chart.waitFor({ state: "hidden" });
  assert.equal(await button("成品效果").getAttribute("aria-pressed"), "true");

  await button("浏览模板").click();
  const shelf = page.getByRole("region", { name: "模板作品集" });
  const cards = shelf.getByRole("button", { name: /^打开模板 · / });
  const families = [
    ["风景", ["落日山径"]], ["植物", ["枝头甜橙", "春日郁金香"]],
    ["动物", ["蓝鲸漫游"]], ["全部", ["落日山径", "枝头甜橙", "春日郁金香", "蓝鲸漫游"]],
  ];
  for (const [family, titles] of families) {
    await shelf.getByRole("button", { name: family, exact: true }).click();
    const names = await cards.evaluateAll(nodes => nodes.map(node => node.getAttribute("aria-label")));
    assert.deepEqual(names, titles.map(title => "打开模板 · " + title));
  }
  await button("打开模板 · 落日山径").click();
  await guide();
  const bead = page.locator(".making-cell:enabled").first();
  const label = await bead.getAttribute("aria-label");
  await bead.click();
  await hasMarks(1);
  await page.getByLabel("每块格数").selectOption("29");
  await hasMarks(1);
  await page.getByLabel("按色号查看").selectOption(label.split(" ").at(-1));
  assert.ok(await page.locator(".making-cell.muted").count() > 0);
  await page.getByLabel("按色号查看").selectOption("");
  await page.getByLabel("每块格数").selectOption("16");
  await button("下一块").click();
  await button("上一块").click();
  await page.reload();
  await guide();
  await hasMarks(1);
  assert.equal(await page.locator(".making-cell.done").getAttribute("aria-label"), label);
  await page.locator(".making-cell.done").click();
  await hasMarks(0);
  await button("返回编辑").click();

  async function download(name) {
    const [file] = await Promise.all([page.waitForEvent("download"), button(name).click()]);
    return readFile(await file.path());
  }
  const project = JSON.parse(await download("备份项目"));
  assert.equal(project.pattern.width, 50);
  assert.equal(project.pattern.cells.length, 2500);
  const png = await download("下载图纸 PNG");
  assert.deepEqual([...png.subarray(0, 8)], [137,80,78,71,13,10,26,10]);
  const csv = (await download("材料 CSV")).toString("utf8");
  assert.ok(project.pattern.palette.every(color => csv.includes(color.code)));
  await page.getByLabel("打开项目", { exact: true }).setInputFiles({
    name: "invalid.json", mimeType: "application/json", buffer: Buffer.from("{"),
  });
  await page.getByRole("alert").filter({ hasText: "无法读取 JSON" }).waitFor();
  assert.equal(await page.locator(".editor-title h1").innerText(), "落日山径");
  await button("打印").click();
  await page.locator(".print-view").getByRole("button", { name: /关闭|返回/ }).click();

  await button("项目档案").click();
  await button("复制").click();
  await page.getByRole("button", { name: "移入回收站 落日山径 副本" }).click();
  await button("回收站 1").click();
  await button("恢复项目").click();
  await button("全部项目 2").click();

  await button("豆影工作台").click();
  await button("编辑锦鲤模板").click();
  const koi = JSON.parse(await download("备份项目"));
  assert.deepEqual([koi.pattern.width, koi.pattern.height], [56, 48]);
  const used = koi.pattern.cells.filter(code => code === firstCode).length;
  assert.ok(used > 0);
  assert.equal(amount, firstCode + " · " + used + " 颗");

  // Refreshing a work tab restores it. Opening the same URL in a new tab
  // shows the cover with an explicit way to resume that draft.
  const homePage = await context.newPage();
  homePage.on("pageerror", error => errors.push(error.message));
  await homePage.goto(origin);
  await homePage.getByRole("button", { name: "继续编辑「丹游锦鲤」" }).click();
  await homePage.getByRole("button", { name: "逐颗制作", exact: true }).waitFor();
  assert.equal(await homePage.locator(".editor-title h1").innerText(), "丹游锦鲤");
  await homePage.close();
  await page.reload();
  await button("逐颗制作").waitFor();
  assert.equal(await page.locator(".editor-title h1").innerText(), "丹游锦鲤");

  await button("豆影工作台").click();
  const image = fileURLToPath(new URL("../examples/geometric.png", import.meta.url));
  await page.locator(".studio-home input[type=file]").setInputFiles(image);
  const productPreview = page.locator('canvas[aria-label="拼豆成品预览"]');
  const liveChart = page.locator('canvas[aria-label="拼豆色号图纸预览"]');
  await page.getByRole("heading", {name:"成品预览", exact:true}).waitFor();
  await productPreview.waitFor();
  assert.match(await page.locator(".steps [aria-current=step]").innerText(), /图片与主体/);
  assert.equal(JSON.parse(await download("备份项目")).pattern, undefined);

  await button("整张图片").click();
  const sceneStats = page.locator("figure").filter({has:productPreview}).locator("figcaption");
  const originalTotal = Number((await sceneStats.innerText()).replaceAll(",", "").match(/(\d+)\s*颗/)[1]);
  await button("擦除选区").click();
  await page.locator(".image-stage canvas").click();
  async function waitMaskCount(erased) {
    await page.waitForFunction(({before, erased}) => {
      const caption = document.querySelector('canvas[aria-label="拼豆成品预览"]')?.closest("figure")?.querySelector("figcaption");
      const match = caption?.textContent.replaceAll(",", "").match(/(\d+)\s*颗/);
      return match && (erased ? Number(match[1]) < before : Number(match[1]) === before);
    }, {before: originalTotal, erased});
  }
  await waitMaskCount(true);
  await button("撤销修补").click();
  await waitMaskCount(false);
  await button("色号图纸").click();
  await liveChart.waitFor();
  const preview = page.locator("figure").filter({ has: liveChart });
  const previewCaption = await preview.locator("figcaption").innerText();
  const dimensions = /(\d+)\s*×\s*(\d+)\s*格/.exec(previewCaption);
  assert.ok(dimensions, "预览应显示实际网格尺寸");
  const columns = Number(dimensions[1]), rows = Number(dimensions[2]);
  const previewCells = await liveChart.evaluate((canvas, [cols, rows]) => {
    const { width, height } = canvas;
    const data = canvas.getContext("2d").getImageData(0, 0, width, height).data;
    return Array.from({length: cols * rows}, (_, i) => {
      const x = Math.floor((i % cols + .5) * width / cols);
      const y = Math.floor((Math.floor(i / cols) + .5) * height / rows);
      const index = 4 * (y * width + x);
      return data[index + 3] ? "#" + Array.from(data.slice(index, index + 3),
        channel => channel.toString(16).padStart(2,"0")).join("") : null;
    });
  }, [columns, rows]);
  const liveColor = preview.getByRole("button", {name:/^高亮 \S+$/}).first();
  const liveCode = (await liveColor.getAttribute("aria-label")).slice(3);
  const fullChart = await liveChart.evaluate(canvas => canvas.toDataURL());
  await liveColor.click();
  assert.equal(await liveColor.getAttribute("aria-pressed"), "true");
  assert.notEqual(await liveChart.evaluate(canvas => canvas.toDataURL()), fullChart);
  const liveUsage = await preview.getByRole("status").filter({hasText:liveCode}).innerText();
  await liveColor.click();
  assert.equal(await liveChart.evaluate(canvas => canvas.toDataURL()), fullChart);

  await button("使用当前方案").click();
  await page.getByRole("heading", {name:"编辑图纸", exact:true}).waitFor();
  const adopted = JSON.parse(await download("备份项目"));
  assert.ok(adopted.mask, "直接采用预览应保留可编辑的选区");
  await page.locator(".steps button").filter({hasText:"图片与主体"}).click();
  await productPreview.waitFor();
  await button("比较三个方案").click();
  const choices = page.locator(".candidate");
  await choices.first().waitFor();
  assert.equal(await choices.count(), 3);
  await choices.filter({has:page.getByRole("heading", {name:"推荐", exact:true})}).click();
  await page.getByRole("heading", {name:"编辑图纸", exact:true}).waitFor();
  assert.equal(await page.getByRole("dialog", {name:"替换当前修改"}).isVisible(), false);
  const recommended = JSON.parse(await download("备份项目")).pattern;
  assert.deepEqual(recommended, adopted.pattern, "直接采用的预览与对应比较方案应完全一致");
  assert.deepEqual([recommended.width, recommended.height], [columns, rows]);
  const palette = new Map(recommended.palette.map(c => [c.code, c.hex.toLowerCase()]));
  assert.deepEqual(previewCells, recommended.cells.map(code => code ? palette.get(code) : null));
  const total = recommended.cells.filter(Boolean).length;
  assert.match(previewCaption.replaceAll(",", ""), new RegExp(total + "\\s*颗"));
  assert.match(previewCaption, new RegExp(new Set(recommended.cells.filter(Boolean)).size + "\\s*色"));
  assert.equal(liveUsage, liveCode + " · " + recommended.cells.filter(code => code === liveCode).length + " 颗");
  await page.locator(".steps button").filter({hasText:"图纸方案"}).click();
  await page.getByText("自定义", { exact: true }).click();
  await page.getByLabel("豆板布局").selectOption("29x29");
  await page.getByLabel("最多颜色").selectOption("8");
  await button("生成对比").click();
  await choices.first().getByText("单板 · 最多 8 色").waitFor();
  await choices.first().click();
  const fitted = JSON.parse(await download("备份项目"));
  assert.ok(fitted.pattern.width <= 29 && fitted.pattern.height <= 29);
  assert.ok(fitted.pattern.palette.length <= 8);
  assert.equal(fitted.tuning.board, "29x29");
  await page.setViewportSize({ width: 390, height: 844 });
  await guide();
  await page.locator(".making-cell:enabled").first().waitFor();
  await page.getByLabel("每块格数").selectOption("32");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await button("豆影工作台").click();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // Verify the production offline shell can actually decode the public cover image.
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, undefined, { timeout: 15000 });
  await context.setOffline(true);
  await page.reload();
  const cover = page.locator(".study-photo img");
  await cover.waitFor();
  await cover.evaluate(img => img.decode());
  await button("编辑锦鲤模板").click();
  await page.getByRole("heading", {name:"丹游锦鲤",exact:true}).waitFor();
  assert.deepEqual(errors, []);
  await verifyConnectivity(browser, origin);
  await verifyLargePreviews(browser, origin);
  console.log("通过：首页预览与色号高亮、模板筛选、跨标签页续作、编辑与导出、项目恢复、图片生成与移动端布局。");
} finally {
  await browser.close();
}
