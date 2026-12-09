import type { Pattern } from "./engine";

// Draw each color once. The extra rows below the circular face form the visible tube wall.
function plasticTube(hex: string) {
  const tile = document.createElement("canvas");
  tile.width = 64;
  tile.height = 78;
  const ctx = tile.getContext("2d")!;
  const radius = 31, cx = 32, cy = 32, drop = 10, hole = 11;
  const disk = (x: number, y: number, r: number) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  ctx.fillStyle = hex;
  disk(cx, cy + drop, radius);
  ctx.fillRect(cx - radius, cy, radius * 2, drop);
  ctx.globalCompositeOperation = "source-atop";
  const side = ctx.createLinearGradient(0, 0, 64, 0);
  side.addColorStop(0, "#30273354");
  side.addColorStop(.25, "#ffffff29");
  side.addColorStop(.75, "#211a2970");
  side.addColorStop(1, "#1a12277d");
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, 64, 78);

  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = hex;
  disk(cx, cy, radius);
  const surface = ctx.createLinearGradient(8, 3, 55, 58);
  surface.addColorStop(0, "#fff9eec0");
  surface.addColorStop(.23, "#fffaf330");
  surface.addColorStop(.55, "#fffaf305");
  surface.addColorStop(1, "#35283b2c");
  ctx.fillStyle = surface;
  disk(cx, cy, radius);
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 2, Math.PI * 1.04, Math.PI * 1.64);
  ctx.strokeStyle = "#ffffffaa";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, hole, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = hex;
  ctx.fill();
  const inner = ctx.createLinearGradient(cx, cy - hole, cx, cy + hole);
  inner.addColorStop(0, "#18131bb5");
  inner.addColorStop(.52, "#251c287d");
  inner.addColorStop(1, "#ffffff47");
  ctx.fillStyle = inner;
  ctx.fill();
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = "#000";
  disk(cx, cy + 6, hole - 2);
  ctx.restore();
  return tile;
}

export function drawBeadScene(canvas: HTMLCanvasElement, pattern: Pattern, aspect: number) {
  const { width, height, palette, cells } = pattern;
  canvas.width = 1080;
  canvas.height = Math.round(canvas.width / aspect);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width, h = canvas.height;
  const light = ctx.createLinearGradient(0, 0, w, h);
  light.addColorStop(0, "#f0dffa");
  light.addColorStop(.47, "#ddc3ee");
  light.addColorStop(1, "#bb9cd8");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);

  const angle = -.062, slope = .90, margin = 1.5;
  const bw = width + margin * 2, bh = height + margin * 2;
  const c = Math.cos(angle), s = Math.abs(Math.sin(angle));
  const pitch = Math.min(w * .9 / (bw*c + bh*s*slope), h * .89 / (bw*s + bh*c*slope));
  ctx.translate(w / 2, h / 2 - pitch * .13);
  ctx.rotate(angle);
  ctx.scale(pitch, pitch * slope);
  ctx.translate(-width / 2, -height / 2);
  // Frosted pegboard, with a second rim below the top face to catch the light.
  ctx.save();
  ctx.shadowColor = "#5d407e57";
  ctx.shadowBlur = h * .015;
  ctx.shadowOffsetX = w * .012;
  ctx.shadowOffsetY = h * .025;
  ctx.fillStyle = "#d4bfdfe0";
  ctx.beginPath();
  ctx.roundRect(-margin, -margin + .15, bw, bh, .6);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(-margin, -margin, bw, bh, .6);
  ctx.fillStyle = "#ffffff3d";
  ctx.fill();
  ctx.lineWidth = .095;
  ctx.strokeStyle = "#fffafadb";
  ctx.stroke();
  // Peg shafts and tips are visible through the holes and in transparent cells.
  const peg = document.createElement("canvas");
  peg.width = peg.height = 36;
  const pen = peg.getContext("2d")!;
  pen.fillStyle = "#71598750";
  pen.beginPath(); pen.ellipse(19, 21, 6, 5, .1, 0, 2*Math.PI); pen.fill();
  pen.fillStyle = "#f8f4fff0";
  pen.beginPath(); pen.ellipse(17, 16, 4.5, 4, 0, 0, 2*Math.PI); pen.fill();
  const pegs = ctx.createPattern(peg, "repeat");
  if (pegs) {
    pegs.setTransform(new DOMMatrix().scale(1 / peg.width));
    ctx.fillStyle = pegs;
    ctx.fillRect(-1, -1, width + 2, height + 2);
  }
  // One shadow pass before the plastic, so adjacent beads don't shade each other's tops.
  ctx.beginPath();
  cells.forEach((code, i) => {
    if (!code) return;
    const x = i % width + .65, y = Math.floor(i / width) + .76;
    ctx.moveTo(x + .5, y);
    ctx.arc(x, y, .5, 0, Math.PI * 2);
  });
  ctx.fillStyle = "#45314940";
  ctx.fill();
  const tiles = new Map(palette.map(color => [color.code, plasticTube(color.hex)]));
  cells.forEach((code, i) => {
    const tile = code && tiles.get(code);
    if (tile) ctx.drawImage(tile, i % width, Math.floor(i / width) - .14, 1, 78 / 64);
  });
}

export function drawBeadChart(canvas: HTMLCanvasElement, pattern: Pattern, highlight: string) {
  const { width, height, palette, cells } = pattern;
  const step = Math.max(4, Math.min(22, Math.floor(1600 / Math.max(width, height))));
  canvas.width = width * step;
  canvas.height = height * step;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const colorMap = new Map(palette.map(color => [color.code, color.hex]));
  cells.forEach((code, i) => {
    if (!code) return;
    const x = i % width * step, y = Math.floor(i / width) * step;
    ctx.globalAlpha = !highlight || highlight === code ? 1 : .15;
    ctx.fillStyle = colorMap.get(code)!;
    ctx.fillRect(x, y, step, step);
    ctx.strokeStyle = highlight === code ? "#574562" : "#24202739";
    ctx.strokeRect(x + .5, y + .5, step - 1, step - 1);
  });
  ctx.globalAlpha = 1;
}
