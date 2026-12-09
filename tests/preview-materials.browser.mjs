import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { json } from "node:stream/consumers";

const { chromium } = createRequire(new URL("../frontend/package.json", import.meta.url))("playwright");
const { origin, username, password, version, image } = await json(process.stdin);
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const response = await context.request.post(origin + "/api/auth/login", {
    data: { username, password }, headers: { Origin: origin },
  });
  assert.equal(response.status(), 200);
  await page.goto(origin);
  await page.locator(".studio-home input[type=file]").setInputFiles({
    name: "red-beads.png", mimeType: "image/png", buffer: Buffer.from(image, "base64"),
  });
  const materials = page.locator(".material-proof");
  async function openMaterials() {
    await materials.locator("summary").waitFor();
    if (!await materials.evaluate(panel => panel.open)) await materials.locator("summary").click();
  }
  await openMaterials();
  await materials.getByText("选择与库存对应的数据库色卡，可查看每色缺额。").waitFor();
  await page.getByLabel("生成色卡", { exact: true }).selectOption("db:" + version);
  await openMaterials();
  const red = materials.locator("tbody tr").filter({ has: page.getByRole("rowheader", { name: "R1", exact: true }) });
  const quantity = red.locator("td").nth(2);
  await quantity.filter({ hasText: /^30$/ }).waitFor();
  const needed = Number(await red.locator("td").first().innerText());
  assert.ok(needed > 30);
  assert.equal(Number(await red.locator("td").last().innerText()), needed - 30);
  await materials.getByLabel("备料余量").selectOption("10");
  assert.equal(Number(await red.locator("td").nth(1).innerText()), Math.ceil(needed * 110 / 100));
  const preset = page.getByLabel("预览方案", { exact: true });
  await preset.selectOption("0");
  await page.waitForFunction(() => document.querySelector("#bead-preview figcaption")?.textContent.includes("32 ×"));
  assert.equal(await materials.getByLabel("备料余量").inputValue(), "10");
  await preset.selectOption("1");
  await page.waitForFunction(() => document.querySelector("#bead-preview figcaption")?.textContent.includes("48 ×"));
  assert.equal(Number(await red.locator("td").first().innerText()), needed);
  await context.setOffline(true);
  await materials.getByText("恢复连接后将重新核对账号库存。").waitFor();
  assert.equal(await quantity.innerText(), "—");
  await context.setOffline(false);
  await quantity.filter({ hasText: /^30$/ }).waitFor();
  await materials.getByLabel("比较替色").selectOption("R1");
  assert.equal(await materials.getByLabel("替代色号").inputValue(), "R2");

  // Compare actual center pixels of the replacement canvas with the exported editor cells.
  const draft = await materials.locator(".material-compare figure").last().evaluate(figure => {
    const canvas = figure.querySelector("canvas");
    const matches = /(\d+) × (\d+) 格/.exec(figure.querySelector("figcaption").textContent);
    const columns = Number(matches[1]), rows = Number(matches[2]);
    const buffer = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    return Array.from({ length: columns * rows }, (_, i) => {
      const x = Math.floor((i % columns + .5) * canvas.width / columns);
      const y = Math.floor((Math.floor(i / columns) + .5) * canvas.height / rows);
      const offset = 4 * (y * canvas.width + x);
      return "#" + Array.from(buffer.slice(offset, offset + 3), channel => channel.toString(16).padStart(2, "0")).join("");
    });
  });
  await materials.getByRole("button", { name: "使用替色方案" }).click();
  await page.getByRole("heading", { name: "编辑图纸", exact: true }).waitFor();
  const [download] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("button", { name: "备份项目", exact: true }).click(),
  ]);
  const saved = JSON.parse(await readFile(await download.path(), "utf8")).pattern;
  assert.equal(saved.paletteId, "db:" + version);
  assert.equal(saved.cells.filter(code => code === "R2").length, needed);
  assert.ok(!saved.cells.includes("R1"));
  const colors = new Map(saved.palette.map(color => [color.code, color.hex.toLowerCase()]));
  assert.deepEqual(draft, saved.cells.map(code => code ? colors.get(code) : "#e9efeb"));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
