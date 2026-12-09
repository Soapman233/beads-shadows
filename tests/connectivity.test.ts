import test from "node:test";
import assert from "node:assert/strict";
import { analyzePieces } from "../frontend/src/connectivity.ts";

test("shared edges join different colors; a transparent hole stays empty", () => {
  const cells = ["a", "b", "a", "b", null, "a", "b", "a", "a"];
  const { pieces, labels } = analyzePieces({ width: 3, cells });
  assert.deepEqual(pieces, [{ id: 1, firstCell: 0, count: 8 }]);
  assert.equal(labels[4], 0);
  assert.equal(labels[8], 1);
});

test("corner contact and adjacent array positions across a row break keep separate parts", () => {
  const { pieces, labels } = analyzePieces({ width: 2, cells: [null, "a", "a", null] });
  assert.equal(pieces.length, 2);
  assert.notEqual(labels[1], labels[2]);
});

test("map labels keep their original part IDs when the largest part is moved to the front", () => {
  const cells = ["b", null, "b", null, null, null, "a", "b"];
  const { pieces, labels } = analyzePieces({ width: 4, cells });
  assert.deepEqual(pieces.map(p => p.count), [3, 1]);
  for (const piece of pieces) {
    assert.equal(labels[piece.firstCell], piece.id);
    assert.equal(labels.filter(id => id === piece.id).length, piece.count);
  }
  assert.deepEqual(cells, ["b", null, "b", null, null, null, "a", "b"]);
  assert.equal(analyzePieces({ width: 4, cells: ["a", "a", ...cells.slice(2)] }).pieces.length, 1);
});

test("fully erased and maximum-size connected or checkerboard charts remain valid", () => {
  assert.equal(analyzePieces({ width: 2, cells: [null, null] }).pieces.length, 0);
  const cells = Array<string | null>(8192).fill("a");
  assert.equal(analyzePieces({ width: 128, cells }).pieces[0].count, 8192);
  const checkerboard = cells.map((_, i) => (i % 128 + Math.floor(i / 128)) % 2 ? "a" : null);
  const { pieces, labels } = analyzePieces({ width: 128, cells: checkerboard });
  assert.equal(pieces.length, 4096);
  assert.ok(pieces.every(p => p.count === 1));
  assert.equal(labels[pieces.at(-1)!.firstCell], 4096);
});
