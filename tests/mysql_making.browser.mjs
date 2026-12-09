// The isolated MySQL unittest supplies its temporary service and a synthetic account over stdin.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(new URL("../frontend/package.json", import.meta.url))("playwright");
const { origin, username, password } = JSON.parse(readFileSync(0, "utf8"));
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
try {
  async function workspace(width) {
    const ctx = await browser.newContext({ viewport: { width, height: 920 } });
    const login = await ctx.request.post(origin + "/api/auth/login", { data: { username, password } });
    assert.equal(login.status(), 200);
    const page = await ctx.newPage();
    await page.goto(origin + "/?view=cloud");
    await page.getByRole("button", { name: "打开", exact: true }).click();
    await page.getByRole("button", { name: "逐颗制作", exact: true }).click();
    await page.getByText("已同步到账号 · 项目版本 1").waitFor();
    return { ctx, page };
  }
  const desktop = await workspace(1280);
  const phone = await workspace(390);
  const toggle = (page, index) => page.locator('.making-cell[data-index="' + index + '"]').click();
  const count = (page, n) => page.waitForFunction(expected =>
    document.querySelectorAll(".making-cell.done").length === expected, n);
  const refresh = page => page.evaluate(() => window.dispatchEvent(new Event("focus")));
  for (let i = 0; i < 20; i++) await toggle(desktop.page, i);
  await count(desktop.page, 20);
  await desktop.page.getByText("已同步到账号 · 项目版本 1").waitFor();
  await refresh(phone.page);
  await count(phone.page, 20);
  await phone.ctx.setOffline(true);
  for (let i = 20; i < 25; i++) await toggle(phone.page, i);
  await toggle(phone.page, 0);
  await count(phone.page, 24);
  await phone.page.getByRole("button", { name: "返回编辑", exact: true }).click();
  await phone.page.getByRole("button", { name: "逐颗制作", exact: true }).click();
  await count(phone.page, 24);
  await toggle(desktop.page, 28);
  await count(desktop.page, 21);
  await desktop.page.getByText("已同步到账号 · 项目版本 1").waitFor();
  await phone.ctx.setOffline(false);
  await phone.page.getByText("已同步到账号 · 项目版本 1").waitFor();
  await count(phone.page, 25);
  await refresh(desktop.page);
  await count(desktop.page, 25);
  const done = page => page.locator(".making-cell.done").evaluateAll(nodes => nodes.map(n => Number(n.dataset.index)));
  const expected = [...Array.from({length:24}, (_, i) => i + 1), 28];
  assert.deepEqual(await done(desktop.page), expected);
  assert.deepEqual(await done(phone.page), expected);
  console.log("通过：桌面与手机共享逐颗进度、离线撤销、重新打开和并发合并。");
} finally {
  await browser.close();
}
