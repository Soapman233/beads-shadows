import { stats, type Color, type Pattern } from "./engine";
import { distanceSquared, hexRgb, srgbToOklab } from "./color";
import { withReserve } from "./materials";
import { isDatabasePalette, type PaletteDefinition } from "./palettes/catalog";

type StockColor = Color & { quantity: number };
export type VersionStock = { versionId: string; colors: StockColor[] };
type Stock = ReadonlyMap<string, StockColor>;

export function matchStock(palette: PaletteDefinition, response: VersionStock): Stock {
  if (!isDatabasePalette(palette.id) || "db:" + response?.versionId !== palette.id || !Array.isArray(response.colors))
    throw Error("库存与预览色卡版本不一致，请刷新库存。");
  const colors = new Map(palette.colors.map(c => [c.code, c.hex.toLowerCase()]));
  const stock = new Map<string, StockColor>();
  for (const color of response.colors) {
    if (!color || typeof color.hex !== "string" || colors.get(color.code) !== color.hex.toLowerCase() ||
      !Number.isSafeInteger(color.quantity) || color.quantity < 0 || stock.has(color.code))
      throw Error("库存色号与预览色卡不一致，请刷新库存。");
    stock.set(color.code, color);
  }
  return stock;
}

export function previewMaterialRows(pattern: Pattern, stock: Stock | undefined, reserve: number) {
  const { counts } = stats(pattern.cells);
  return pattern.palette.filter(c => counts[c.code]).map(color => {
    const needed = counts[color.code];
    const required = withReserve(needed, reserve);
    const quantity = stock ? stock.get(color.code)?.quantity ?? 0 : undefined;
    return { ...color, needed, required, quantity,
      missing: quantity === undefined ? undefined : Math.max(0, required - quantity) };
  }).sort((a, b) => (b.missing ?? 0) - (a.missing ?? 0) || b.needed - a.needed || a.code.localeCompare(b.code));
}

export function availableReplacements(sourceCode: string, rows: ReturnType<typeof previewMaterialRows>,
  stock: Stock, reserve: number) {
  const source = rows.find(row => row.code === sourceCode);
  if (!source?.missing) return [];
  const counts = new Map(rows.map(row => [row.code, row.needed]));
  const lab = srgbToOklab(hexRgb(source.hex));
  return [...stock.values()]
    .filter(target => target.code !== sourceCode)
    .map(target => ({ ...target, required: withReserve(source.needed + (counts.get(target.code) ?? 0), reserve),
      distance: distanceSquared(lab, srgbToOklab(hexRgb(target.hex))) }))
    .filter(target => target.quantity >= target.required)
    .sort((a, b) => a.distance - b.distance || a.code.localeCompare(b.code));
}
