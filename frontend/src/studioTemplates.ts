import { getPalette } from "./palettes/catalog";
import type { Pattern } from "./engine";

export interface StudioTemplate {
  title: string;
  category: string;
  backdrop: string;
  pattern: Pattern;
}

type Point = [number, number];

// All artwork is drawn on the same integer grid that is opened in the editor.
class BeadGrid {
  cells: (string | null)[];
  constructor(public width: number, public height: number) {
    this.cells = Array(width * height).fill(null);
  }
  paint(code: string | null, inside: (x: number, y: number) => boolean) {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (inside(x, y)) this.cells[y * this.width + x] = code;
      }
    }
  }
  oval(code: string, x: number, y: number, rx: number, ry = rx) {
    this.paint(code, (a, b) => ((a - x) / rx) ** 2 + ((b - y) / ry) ** 2 <= 1);
  }
  poly(code: string, ...points: Point[]) {
    this.paint(code, (x, y) => {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [ax, ay] = points[i], [bx, by] = points[j];
        if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
      }
      return inside;
    });
  }
  pattern(): Pattern {
    const source = getPalette("pixel-mard")!;
    const used = new Set(this.cells);
    const palette = source.colors.filter(c => used.has(c.code));
    return { width: this.width, height: this.height, paletteId: source.id,
      paletteName: source.name, paletteInfo: source.info, cells: this.cells, palette,
      colorLimit: palette.length, algorithm: "studio-template-v1" };
  }
}

function alpine() {
  const g = new BeadGrid(50, 50);
  g.paint("F23", () => true);
  g.paint("A6", (_, y) => y >= 12);
  g.oval("A25", 33, 15, 7.5);
  g.oval("E16", 33, 15, 5.9);
  g.poly("A11", [0,12],[7,12],[7,11],[14,11],[14,13],[19,13],[19,14],[0,14]);
  g.poly("E23",[0,30],[12,18],[17,22],[23,14],[34,25],[40,20],[50,28],[50,41],[0,41]);
  g.poly("E16",[17,21],[23,14],[29,20],[25,19],[25,21],[22,18],[21,20],[20,19]);
  g.poly("B25",[0,25],[7,29],[16,23],[22,29],[31,24],[45,31],[50,27],[50,42],[0,42]);
  g.poly("C18",[0,24],[7,28],[13,34],[21,36],[32,34],[39,31],[50,27],[50,50],[0,50]);
  g.poly("C22",[4,34],[20,32],[38,33],[31,35],[22,36],[33,36],[31,38],[16,40],[25,40],[28,42],[13,47],[3,47],[20,42],[10,41],[11,39],[24,37],[14,37],[15,35]);
  g.poly("A11",[18,33],[36,33],[30,34],[17,34]);
  for (const [x,y,s] of [[4,35,13],[10,37,10],[14,35,6],[42,35,11],[47,32,14],[36,36,6]]) {
    g.poly("C18", [x,y-s],[x+2,y-s*.55],[x+1,y-s*.55],[x+4,y-s*.14],[x+2,y-s*.14],[x+4,y],[x-4,y],[x-2,y-s*.14],[x-4,y-s*.14],[x-1,y-s*.55],[x-2,y-s*.55]);
  }
  g.paint(null, (x,y) => Math.hypot(x-24.5,y-24.5)>24.5);
  return g.pattern();
}
function citrus() {
  const g = new BeadGrid(32, 32);
  g.poly("B9",[6,28],[11,20],[18,13],[23,4],[25,4],[21,14],[13,22],[8,28]);
  g.poly("B25",[17,14],[12,13],[7,8],[7,4],[13,6],[17,10]);
  g.poly("B9",[20,12],[23,6],[29,4],[29,9],[25,12]);
  g.poly("B25",[10,23],[7,22],[3,16],[8,17],[12,21]);
  g.oval("F13",21,20,7,7.5); g.oval("A6",20,19,6.1,6.3);
  g.oval("A25",18,17,1.8,2.2); g.oval("B9",21,13,2,1);
  g.oval("A8",10,13,4.2); g.oval("A25",9,12,2,2);
  return g.pattern();
}
function tulips() {
  const g = new BeadGrid(32, 32);
  g.poly("B9",[14,8],[16,8],[18,29],[16,29]);
  g.poly("B25",[22,12],[24,11],[20,24],[17,30],[15,30]);
  g.poly("B25",[16,27],[9,25],[5,20],[3,15],[9,18],[13,22]);
  g.poly("B9",[17,28],[20,23],[27,20],[25,24],[20,28]);
  g.poly("F19",[7,4],[11,7],[13,2],[17,6],[20,3],[20,10],[17,14],[12,15],[9,12]);
  g.poly("F9",[7,4],[12,9],[15,13],[13,14],[9,12]);
  g.poly("F14",[13,2],[16,5],[17,8],[14,10],[12,7]);
  g.poly("F23",[19,11],[22,13],[24,8],[26,11],[29,9],[28,15],[25,18],[21,18]);
  g.poly("A11",[24,8],[26,11],[24,14],[22,13]);
  return g.pattern();
}
function whale() {
  const g = new BeadGrid(36, 30);
  g.poly("C19",[9,17],[5,15],[2,10],[2,15],[4,19],[2,22],[7,22],[12,20]);
  g.oval("C19",21,17,11.6,7.8); g.oval("C22",24,15.5,8,5);
  g.poly("E16",[11,19],[15,21],[21,21],[27,20],[32,17],[32,20],[28,23],[24,25],[17,25],[13,23]);
  g.poly("B21",[19,20],[24,20],[22,23],[17,25],[18,22]);
  g.oval("C18",27,16,1); g.oval("F14",28,18,1.6,.7);
  g.poly("C22",[21,8],[18,6],[15,6],[15,4],[19,4],[21,6],[23,2],[26,2],[26,4],[24,4],[22,8]);
  return g.pattern();
}

export const featured: StudioTemplate = { title: "落日山径", category: "风景徽章", backdrop: "#284c42", pattern: alpine() };
export const starters: StudioTemplate[] = [
  { title: "枝头甜橙", category: "果实", backdrop: "#f0e3c7", pattern: citrus() },
  { title: "春日郁金香", category: "花卉", backdrop: "#eddbdc", pattern: tulips() },
  { title: "蓝鲸漫游", category: "海洋", backdrop: "#d6e6e9", pattern: whale() },
];


// Original koi bead chart. One character corresponds to one peg, with bare pegs marked by dots.
function koi(): Pattern {
  const colors: Record<string, string> = {
    w: "H18", // Porcelain white
    i: "H13", // Warm ivory
    s: "H14", // Cool fin shadows
    o: "A14", // Persimmon
    r: "F13", // Vermilion
    g: "A7",  // Golden orange
    k: "H6",  // Charcoal
  };
  const rows = [
    "........................................................",
    "........................................................",
    "........................................................",
    ".............................................ww.........",
    "........................................wwkwoooww.......",
    ".......................................wkkkoogooow......",
    ".....................iiiiiii.......wwwwwwkggggggsow.....",
    ".....................wwwwiiiii....wwwwwwooggooooossw....",
    "....................iwwwwwwiiiiioorwwwwooogooooooosi....",
    "....................iwwwwwwwiiwoooorwkwooooooooooowi....",
    "....................iiwwswwwwwrooookkkwooooooooowwki....",
    "....................iiiwwssswwrgoookkwwooooooorwkkk.....",
    ".....................iwwwwwwwwrggookkwworrrrrrowkkk.....",
    ".....................iiwwwwwwwggggiorrwwrrrrrwwwkii.....",
    "......................iiiwwwwwwgwioooorrwrriiwwwii......",
    "........................iwwwwwwwioooooorrwiiwwwiii......",
    "........................wwwwwiwwioooooooriiiwwiiii......",
    ".......................wwwwwwiwiooooooooriiwwiiii.......",
    ".......................wwwwkwwioooorrrrriwwwiiii........",
    "......................wwwkkkiiiooorrrrrrwiiiiii.........",
    "......................wwwkkkiioooorrrrriiiiiii..........",
    "......................wwwwwkrrrrrrrwwwiiiiii............",
    "......................ooowwwwrrrrrwwiiiiiii.............",
    "......................oooowwwwwwwwiiiiiiwii.............",
    "......................oooowwwwwwwiiiiiisswii............",
    "......................oooooooowwiiiiiwssswii............",
    "..iiiii...............oooooooowiiiiiwwwsswii............",
    "..iwwiiii.............ooooooooiiiiiiwwwsswwi............",
    "...iwwwwii...........wwooookriiiiiiiiwwsswwi............",
    "...iiwwwwii..........wooookkkiii..iiiwwswwii............",
    "....iwwwwwii.........wrrrrrkiii...iiiwwwwwi.............",
    "....iiwwwwwii.......wwrrrrrrii....iiwwwwwwi.............",
    ".....iwwwwwwii.....wwwrrrrrii.....iiwwiwwii.............",
    ".......iwwwwwii...wwwwwrrrii......iwwwwwii..............",
    "........iiwwwwiiwwooowwiiiii......iwwiwii...............",
    ".........iiwwwwwoooowiiiiii.......iiiiii................",
    ".......issssswwwooooiiiii........iiiii..................",
    ".....iisssswwwwiioiiiiii.........ii.....................",
    "....iisswwwwwwiiiiiiiiii................................",
    "...iiswwwwwwwiii....iii.................................",
    "..iiiwwwwwwiiii.....ii..................................",
    "..iiwwwiiiii........i...................................",
    "..iwiii.................................................",
    "..ii....................................................",
    "..i.....................................................",
    "........................................................",
    "........................................................",
    "........................................................",
  ];
  const grid = new BeadGrid(rows[0].length, rows.length);
  grid.cells = rows.flatMap(row => Array.from(row, bead => bead === "." ? null : colors[bead]));
  return grid.pattern();
}

export const koiTemplate: StudioTemplate = {
  title: "丹游锦鲤",
  category: "锦鲤",
  backdrop: "#c4b4fa",
  pattern: koi(),
};
