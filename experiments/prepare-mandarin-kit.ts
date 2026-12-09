import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { stats, type Pattern } from "../frontend/src/engine";
import { materialsCSV, withReserve } from "../frontend/src/materials";
import { getPalette } from "../frontend/src/palettes/catalog";
import { validateProject } from "../frontend/src/project";

// The detached leaf and its two-cell bridge make an inspectable pair on a single 29×29 board.
const rows = [
  ".......llgg..",
  "......lggg...",
  "......gg.....",
  "......ss.....",
  ".....sss.....",
  "...ooooooo...",
  "..ohhoooooo..",
  ".ohhoooooood.",
  ".ooooooooood.",
  ".ooooooooood.",
  "..ooooooood..",
  "...ooodddd...",
  "....ddddd....",
];
const codes: Record<string, string> = { l: "B16", g: "B12", s: "B9", o: "A7", h: "A3", d: "A14" };
const card = getPalette("legacy-mard220")!;
const output = fileURLToPath(new URL(process.argv.includes("--test-fixtures")
  ? "../tmp/studio-making-fixtures/" : "../output/mandarin-making-kit/", import.meta.url));
mkdirSync(output, { recursive: true });
const write = (file: string, text: string) => writeFileSync(join(output, file), text);
function chart(connected: boolean) {
  const cells = rows.flatMap((row, y) => [...row].map(c => y === 3 && !connected ? null : codes[c] ?? null));
  const pattern: Pattern = {
    cells, width: rows[0].length, height: rows.length, paletteId: card.id,
    paletteName: card.name, paletteInfo: card.info, colorLimit: 8,
    palette: card.colors.filter(c => cells.includes(c.code)),
  };
  return validateProject({ schemaVersion: 2, paletteId: card.id, pattern, step: 3,
    selectionMode: "whole", selectionDirty: false, points: [], locked: [], pitch: 5 });
}
const before = chart(false), after = chart(true), pattern = after.pattern!;
write("01-分离的叶片.json", JSON.stringify(before));
write("02-连成一件的小橘子.json", JSON.stringify(after));
write("材料清单.csv", materialsCSV(pattern, 10, "小橘子"));
const { counts, total } = stats(pattern.cells);
const symbol = new Map(pattern.palette.map((c, i) => [c.code, i + 1]));
const gridRows = rows.map((row, y) => '<tr><th>' + (y + 1) + '</th>' + [...row].map(c =>
  codes[c] ? '<td>' + symbol.get(codes[c]) + '</td>' : '<td class="empty">·</td>').join('') + '</tr>');
const materials = pattern.palette.map(c => '<tr><td>' + symbol.get(c.code) + '</td><td><i style="background:' + c.hex +
  '"></i> ' + c.code + '</td><td>' + counts[c.code] + '</td><td>' + withReserve(counts[c.code], 10) + '</td><td></td></tr>');
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>小橘子 · 制作核对单</title>
<style>@page{size:A4;margin:15mm}body{max-width:175mm;margin:auto;font:14px/1.5 system-ui,sans-serif;color:#262229}
h1{margin:.2em 0}h2{font-size:16px;margin:12px 0 4px}p{margin:4px 0}table{border-collapse:collapse}td,th{border:1px solid #777;text-align:center;padding:3px 8px}
.grid td,.grid th{width:6mm;height:6mm;padding:0}.grid th{font:11px monospace;background:#eee}.empty{color:#bbb}i{display:inline-block;width:13px;height:13px;border:1px solid #777;vertical-align:middle}
.ruler{width:50mm;height:2mm;border:1px solid;border-top:0;box-sizing:border-box}</style>
<h1>小橘子 · 制作核对单</h1><p>${pattern.width} × ${pattern.height} 格 · ${total} 颗 · ${pattern.palette.length} 色 · 1 块 29 × 29 豆板</p>
<p>在工作台打开 01 项目，展开单件连通检查，找到分离的叶片；对照 02 项目检查修补的两格。按下图摆豆。</p>
<h2>单件施工图</h2><table class="grid"><tr><th></th>${[...rows[0]].map((_, x) => '<th>'+(x+1)+'</th>').join('')}</tr>${gridRows.join('')}</table>
<p>左上为第 1 行第 1 列。数字对应下表，点为空格。第 4 行第 7、8 列是新增的连接。</p>
<h2>材料与现场记录</h2><table><tr><th>图例</th><th>MARD 色号</th><th>图纸用量</th><th>多备 10%</th><th>实际使用</th></tr>${materials.join('')}</table>
<p>开工前按手头色卡核对；按 100% 打印，用直尺核对下方 50 mm 标尺。图纸用于逐格阅读。</p><div class="ruler"></div>
<p>拼豆品牌／批次 __________　实际钉距 ______ mm　耗时 ______ 分钟</p>
<p>冷却后实测宽 × 高 __________ mm　叶片是否与主体相连 __________</p>
<p>返工位置、实物颜色与预览差别 __________________________________</p>
<p>在同一光线下拍摄拼好和熨好后的作品，附上对应项目与材料批次。</p></html>`;
write("施工与现场记录.html", html);
console.log(`已生成小橘子实物包 · ${total} 颗 · ${pattern.palette.length} 色`);
