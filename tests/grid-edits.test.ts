import test from "node:test";
import assert from "node:assert/strict";
import { floodFill, mirrorSelection, wholeGrid } from "../frontend/src/gridEdits.ts";

const grid = {
  width: 3, height: 3,
  cells: ["A", "A", "B", "A", "B", "A", "B", "A", null],
};
test("fill changes only edge-connected cells, without crossing row boundaries", () => {
  const result = floodFill(grid, { x: 0, y: 0 }, null);
  assert.deepEqual(result, [null, null, "B", null, "B", "A", "B", "A", null]);
  assert.equal(grid.cells[0], "A");
  assert.deepEqual(floodFill(grid, { x: 2, y: 2 }, "B").slice(-2), ["A", "B"]);
});
test("selection clips fill, including paths through cells outside the selection", () => {
  const joined = { width: 3, height: 2, cells: ["A", "B", "A", "A", "A", "A"] };
  assert.deepEqual(floodFill(joined, { x: 0, y: 0 }, "C", [0,0,2,0]), ["C","B","A","A","A","A"]);
  assert.equal(floodFill(joined, { x: 0, y: 1 }, "C", [0,0,2,0]), joined.cells);
  assert.equal(floodFill(joined, { x: 0, y: 1 }, "A"), joined.cells);
});
test("bucket fills the maximum supported pattern without recursion", () => {
  const large = { width: 128, height: 64, cells: Array<string | null>(8192).fill(null) };
  const result = floodFill(large, { x: 127, y: 63 }, "A");
  assert.ok(result.every(c => c === "A"));
  assert.ok(large.cells.every(c => c === null));
});
test("mirror swaps within the rectangle and returns the original for a symmetric region", () => {
  const h = mirrorSelection(grid, [1,1,2,2], "horizontal");
  assert.deepEqual(h, ["A","A","B","A","A","B","B",null,"A"]);
  const v = mirrorSelection(grid, [1,1,2,2], "vertical");
  assert.deepEqual(v, ["A","A","B","A","A",null,"B","B","A"]);
  assert.deepEqual(mirrorSelection({ ...grid, cells: v }, [1,1,2,2], "vertical"), grid.cells);
  assert.equal(mirrorSelection(grid, [0,0,1,0], "horizontal"), grid.cells);
  assert.deepEqual(wholeGrid(grid), [0,0,2,2]);
});
