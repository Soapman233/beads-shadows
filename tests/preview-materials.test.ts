import test from "node:test";
import assert from "node:assert/strict";
import { getPatternPalette, planColorReplace, type Pattern } from "../frontend/src/engine";
import { DATABASE_PALETTES, PALETTES } from "../frontend/src/palettes/catalog";
import { availableReplacements, matchStock, previewMaterialRows } from "../frontend/src/previewMaterials";
import { materialsCSV } from "../frontend/src/materials";

const versionId = "dcdcdcdc-1234-4321-abcd-dcdcdcdcdcdc";
const red = { code: "R1", hex: "#FF0000" }, orange = { code: "O1", hex: "#E94A19" };
const cherry = { code: "R2", hex: "#F51C04" }, black = { code: "K1", hex: "#101010" };
const palette = { ...PALETTES[0], id: "db:" + versionId, colors: [red, orange, cherry, black] };
const pattern: Pattern = {
  width: 10, height: 10, colorLimit: 8, paletteName: palette.name, paletteInfo: palette.info,
  paletteId: palette.id, palette: [red, orange, black], cells: [
    ...Array(80).fill("R1"), ...Array(10).fill("O1"), ...Array(8).fill("K1"), null, null,
  ],
};
test("preview distinguishes unknown stock from zero and uses the exported per-color reserve", () => {
  assert.ok(previewMaterialRows(pattern, undefined, 10).every(row => row.quantity === undefined && row.missing === undefined));
  const stock = matchStock(palette, { versionId, colors: [{ ...red, quantity: 30 }] });
  const redRow = previewMaterialRows(pattern, stock, 0)[0];
  assert.deepEqual([redRow.needed, redRow.quantity, redRow.missing], [80,30,50]);
  const reserved = previewMaterialRows(pattern, stock, 10);
  assert.deepEqual(reserved.map(row => [row.code, row.required, row.missing]),
    [["R1",88,58],["O1",11,11],["K1",9,9]]);
  assert.match(materialsCSV(pattern, 10), /"R1","#FF0000","80","88"/);
});
test("preview refuses foreign versions, untrusted colors, duplicate codes and invalid quantities", () => {
  assert.throws(() => matchStock(palette, { versionId: "other", colors: [] }));
  for (const colors of [[{ ...red, hex: black.hex, quantity: 30 }], [{ ...red, quantity: -1 }],
    [{ ...red, quantity: 2 }, { ...red, quantity: 3 }]]) assert.throws(() => matchStock(palette, { versionId, colors }));
});
test("a replacement covers both source and destination after reserve, including prior demand", () => {
  const stock = matchStock(palette, { versionId, colors: [
    { ...red, quantity: 30 }, { ...orange, quantity: 98 }, { ...cherry, quantity: 88 }, { ...black, quantity: 97 },
  ] });
  const rows = previewMaterialRows(pattern, stock, 10);
  const replacements = availableReplacements("R1", rows, stock, 10);
  assert.deepEqual(replacements.map(c => [c.code,c.required]), [["R2",88],["K1",97]]);
  assert.deepEqual(availableReplacements("O1", rows, stock, 10), []);
  DATABASE_PALETTES.set(palette.id, palette);
  try {
    assert.ok(getPatternPalette(pattern));
    assert.equal(getPatternPalette({ ...pattern, palette: [{ ...red, hex: "#ABCDEF" },orange,black] }), undefined);
    const swap = planColorReplace(pattern, "R1", replacements[0].code);
    assert.equal(swap.affected, 80);
    assert.deepEqual(swap.pattern.cells, pattern.cells.map(c => c === "R1" ? "R2" : c));
    assert.ok(previewMaterialRows(swap.pattern, stock, 10).every(row => row.missing === 0));
  } finally { DATABASE_PALETTES.delete(palette.id); }
});
