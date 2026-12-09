import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { featured, koiTemplate, starters } from "../frontend/src/studioTemplates";
import { stats } from "../frontend/src/engine";
import { validateProject } from "../frontend/src/project";
import { createProjectStorage } from "../frontend/src/storage";
import { visibleMarks } from "../frontend/src/makingProgress";

createRequire(new URL("../frontend/package.json", import.meta.url))("fake-indexeddb/auto");

test("every studio artwork opens as a valid editable chart with actual MARD colors and transparent cells", () => {
  for (const item of [featured, ...starters, koiTemplate]) {
    const project = validateProject({ schemaVersion: 2, step: 3, pattern: item.pattern });
    const pattern = project.pattern!;
    const { counts, total } = stats(pattern.cells);
    assert.deepEqual(pattern.cells, item.pattern.cells);
    assert.ok(total > 0 && total < pattern.width * pattern.height);
    assert.deepEqual(Object.keys(counts).sort(), pattern.palette.map(c => c.code).sort());
    assert.equal(pattern.paletteId, "pixel-mard");
  }
});

test("the koi can be fused into one connected piece on its 56 by 48 chart", () => {
  const { width, height, cells } = koiTemplate.pattern;
  assert.deepEqual([width, height], [56, 48]);
  const start = cells.findIndex(code => code !== null);
  const visited = new Set([start]), queue = [start];
  while (queue.length) {
    const index = queue.pop()!;
    const x = index % width, y = Math.floor(index / width);
    for (const [col, row] of [[x-1, y], [x+1, y], [x, y-1], [x, y+1]]) {
      if (col < 0 || col >= width || row < 0 || row >= height) continue;
      const adjacent = row * width + col;
      if (cells[adjacent] === null || visited.has(adjacent)) continue;
      visited.add(adjacent);
      queue.push(adjacent);
    }
  }
  assert.equal(visited.size, stats(cells).total);
  assert.equal(visited.size, 936);
});

test("making progress merges independent tabs and is isolated by chart, project and account", async () => {
  const first = createProjectStorage("maker-test");
  const otherTab = createProjectStorage("maker-test");
  await Promise.all([
    first.makingMarks("project", "original", {index: 4, done: true}),
    otherTab.makingMarks("project", "original", {index: 7, done: true}),
  ]);
  assert.deepEqual((await otherTab.makingMarks("project", "original")).sort(), [4,7]);
  assert.deepEqual(await first.makingMarks("duplicate", "original"), []);
  assert.deepEqual(await first.makingMarks("project", "edited"), []);
  assert.deepEqual(await createProjectStorage("other-maker").makingMarks("project","original"), []);
  await first.makingMarks("project", "original", { index: 4, done: false });
  assert.deepEqual(await otherTab.makingMarks("project", "original"), [7]);
});

test("offline placements survive reopening, stale receipts and an undo in another tab", async () => {
  const first = createProjectStorage("sync-maker"), next = createProjectStorage("sync-maker");
  const target = ["local", "chart", "cloud", 1] as const;
  await first.makingMarks("local", "chart", { index: 4, done: true });
  const initial = await first.makingQueue(...target);
  assert.deepEqual([...visibleMarks(initial)], [4]);
  await first.makingQueue(...target, { placement: { index: 4, done: false } });
  const reopened = await next.makingQueue(...target, { placement: { index: 7, done: true } });
  assert.equal(reopened.device, initial.device);
  assert.deepEqual([...visibleMarks(reopened)], [7]);
  const oldAck = await first.makingQueue(...target, { snapshot: { marks: [4, 8], revision: 2 }, acknowledged: 1 });
  assert.deepEqual([...visibleMarks(oldAck)].sort(), [7, 8]);
  await next.makingQueue(...target, { snapshot: { marks: [7, 8], revision: 3 }, acknowledged: 3 });
  const stale = await first.makingQueue(...target, { snapshot: { marks: [4], revision: 1 }, acknowledged: 1 });
  assert.deepEqual(stale.pending, []);
  assert.deepEqual([...visibleMarks(stale)], [7, 8]);
  assert.deepEqual([...visibleMarks(await first.makingQueue("local", "chart", "cloud", 2))], []);
  assert.deepEqual([...visibleMarks(await createProjectStorage("different-user").makingQueue(...target))], []);
});
