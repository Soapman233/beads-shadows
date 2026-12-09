import assert from "node:assert/strict";

async function assertFits(canvas, frameSelector, preserveRatio = false) {
  const bounds = await canvas.evaluate((element, selector) => {
    const frame = element.closest(selector);
    const view = frame.getBoundingClientRect(), box = element.getBoundingClientRect();
    return {
      left: box.left - view.left, top: box.top - view.top,
      right: view.right - box.right, bottom: view.bottom - box.bottom,
      width: box.width, height: box.height, ratio: element.width / element.height,
    };
  }, frameSelector);
  assert.ok(bounds.width > 0 && bounds.height > 0);
  assert.ok(Math.min(bounds.left, bounds.top, bounds.right, bounds.bottom) >= -1,
    frameSelector + " must show every canvas edge: " + JSON.stringify(bounds));
  if (preserveRatio) {
    assert.ok(Math.abs(bounds.width - bounds.height * bounds.ratio) < 2,
      frameSelector + " must preserve the image aspect ratio for pointer coordinates");
  }
}

export async function verifyLargePreviews(browser, origin) {
  for (const [width, height] of [[4800, 1200], [1600, 4000]]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
    try {
      const page = await context.newPage();
      await page.goto(origin);
      const png = await page.evaluate(([w, h]) => {
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext("2d");
        ["#ff0000", "#00ff00", "#0000ff", "#ffff00"].forEach((color, i) => {
          ctx.fillStyle = color;
          ctx.fillRect((i % 2) * w / 2, Math.floor(i / 2) * h / 2, w / 2, h / 2);
        });
        return canvas.toDataURL("image/png").split(",")[1];
      }, [width, height]);
      await page.locator(".studio-home input[type=file]").setInputFiles({
        name: "large-" + width + ".png", mimeType: "image/png", buffer: Buffer.from(png, "base64"),
      });
      const scene = page.getByRole("img", { name: "拼豆成品预览", exact: true });
      const chart = page.getByRole("img", { name: "拼豆色号图纸预览", exact: true });
      const source = page.locator(".image-stage canvas");
      const subject = page.locator(".subject-preview canvas");
      await scene.waitFor();
      await page.getByRole("button", { name: "整张图片", exact: true }).click();
      await page.getByText("检查主体选区", { exact: true }).click();
      await subject.waitFor();
      const corners = await subject.evaluate(c => {
        const ctx = c.getContext("2d");
        return [[0, 0], [c.width - 1, 0], [0, c.height - 1], [c.width - 1, c.height - 1]]
          .map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data));
      });
      assert.deepEqual(corners, [[255,0,0,255], [0,255,0,255], [0,0,255,255], [255,255,0,255]]);
      for (const viewport of [{ width: 1440, height: 960 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(viewport);
        await assertFits(source, ".image-stage", true);
        await assertFits(subject, ".subject-preview", true);
        await scene.waitFor();
        await assertFits(scene, ".proof-scroll");
        await page.getByRole("button", { name: "色号图纸", exact: true }).click();
        await chart.waitFor();
        await assertFits(chart, ".proof-scroll");
        await page.getByRole("button", { name: "成品效果", exact: true }).click();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }

      // The canvas bounds are also the coordinate system for pointer edits.
      await page.getByRole("button", { name: "擦除选区", exact: true }).click();
      const box = await source.boundingBox();
      await source.click({ position: { x: box.width * .92, y: box.height * .92 } });
      await page.waitForFunction(() => {
        const c = document.querySelector(".subject-preview canvas");
        return c.getContext("2d").getImageData(Math.floor(c.width * .92), Math.floor(c.height * .92), 1, 1).data[3] === 0;
      });
    } finally {
      await context.close();
    }
  }
}
