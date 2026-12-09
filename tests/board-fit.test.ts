import test from "node:test";
import assert from "node:assert/strict";
import { generateCandidates, generatePattern, generateRefinedPattern, sampleGrid } from "../frontend/src/engine.ts";
import { generateConstrainedPattern } from "../frontend/src/constraints.ts";
import { validateProject } from "../frontend/src/project.ts";
import { BOARDS, type BoardId } from "../frontend/src/config.ts";

const colors = [{ code: "R", hex: "#ff0000" }, { code: "B", hex: "#0000ff" }];
function subject(w: number, h: number, foregroundWidth: number, foregroundHeight: number) {
  const pixels = new Uint8ClampedArray(w * h * 4);
  const mask = new Uint8Array(w * h).fill(1);
  const left = Math.floor((w - foregroundWidth) / 2), top = Math.floor((h - foregroundHeight) / 2);
  for (let y = top; y < top + foregroundHeight; y++)
    for (let x = left; x < left + foregroundWidth; x++)
      pixels.set(x < left + foregroundWidth / 2 ? [255,0,0,255] : [0,0,255,255], 4 * (y * w + x));
  // An opaque speck in the selected image's excluded area must not enlarge the board.
  pixels.set([0,255,0,255], 0);
  mask[0] = 0;
  return { pixels, mask };
}

test("board size follows the tight mask/alpha crop on landscape and portrait subjects", () => {
  for (const [width, height] of [[24,12], [12,24], [1,150], [150,1], [1,1]]) {
    const w = width + 12, h = height + 20, { pixels, mask } = subject(w, h, width, height);
    for (const id of Object.keys(BOARDS) as BoardId[]) {
      const board = BOARDS[id], grid = sampleGrid(pixels,w,h,mask,id);
      const scale = Math.min(board.width / width, board.height / height);
      assert.deepEqual(grid.crop, [6,10,6+width,10+height]);
      assert.deepEqual([grid.width, grid.height], [Math.max(1,Math.round(width*scale)), Math.max(1,Math.round(height*scale))]);
      assert.ok(grid.width <= board.width && grid.height <= board.height && grid.values.length <= 8192);
      assert.ok(grid.values.every(Boolean));
    }
  }
});

test("board fitting applies to all custom and detailed candidates, with valid project round trips", () => {
  const { pixels, mask } = subject(100, 100, 24, 12), board = "58x29";
  const out = [
    generatePattern(pixels,100,100,mask,board,8,colors,"mean"),
    generatePattern(pixels,100,100,mask,board,8,colors,"dominant"),
    generateRefinedPattern(pixels,100,100,mask,board,8,colors),
    generateConstrainedPattern(pixels,100,100,mask,board,8,{required:[], roi:[0,0,0.5,1]},colors),
  ];
  const tuning = { width: 48, colors: 8, board };
  for (const pattern of out) {
    assert.deepEqual([pattern.width,pattern.height], [58,29]);
    assert.equal(pattern.colorLimit,8);
    assert.deepEqual(new Set(pattern.cells),new Set(["R","B"]));
    const project = validateProject({ schemaVersion:2, pattern, tuning });
    assert.deepEqual(project.tuning,tuning);
    assert.deepEqual(project.pattern?.cells,pattern.cells);
  }
  assert.throws(() => validateProject({ schemaVersion:2, pattern:out[0], tuning:{...tuning, board:"100x100"} }));
  assert.throws(() => sampleGrid(pixels,100,100,new Uint8Array(10_000),board), /前景/);
});

test("default recommendations still open the sizing page for a thin vertical subject", () => {
  const { pixels, mask } = subject(32,320,1,300);
  const options = generateCandidates(pixels,32,320,mask,colors);
  assert.equal(options.length,3);
  assert.ok(options.every(item => item.board && item.pattern.width === 1));
});

test("a one-pixel diagonal remains traceable on a small board while its empty corners stay clear", () => {
  const size = 870, pixels = new Uint8ClampedArray(size * size * 4), mask = new Uint8Array(size * size);
  for (let i = 0; i < size; i++) {
    const index = i * size + i;
    pixels.set([255,0,0,255], index * 4);
    mask[index] = 1;
  }
  const grid = sampleGrid(pixels,size,size,mask,"29x29","dominant");
  assert.equal(grid.values.filter(Boolean).length,29);
  assert.deepEqual(grid.values[0], [255,0,0]);
  assert.equal(grid.values[28],null);
});
