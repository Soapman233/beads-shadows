import { GRID_WIDTHS, COLOR_LIMITS, isBoardId, type BoardId } from "./config";
import { validateConstraints, type Constraints } from "./constraints";
import { stats, type Pattern } from "./engine";
import { getPalette, isDatabasePalette } from "./palettes/catalog";
export type Project = {
  schemaVersion: 2;
  normalization?: string;
  paletteId?: string;
  constraints?: Constraints;
  pattern?: Pattern;
  source?: string;
  mask?: string;
  box?: number[];
  points: { x: number; y: number; label: number }[];
  locked: string[];
  step: number;
  pitch: number;
  selectionMode: string;
  selectionDirty: boolean;
  tuning?: { width: number; colors: number; board?: BoardId };
};
const fail = () => {
  throw Error("项目格式无效或超过限制");
};
export function validateProject(raw: any): Project {
  if (!raw || ![1, 2].includes(raw.schemaVersion))
    throw Error("不支持的项目版本");
  const p = raw.schemaVersion === 1 ? raw : raw.pattern;
  for (const id of [raw.paletteId, p?.paletteId])
    if (id !== undefined && (typeof id !== "string" || (!getPalette(id) && !isDatabasePalette(id)))) fail();
  let pattern: Pattern | undefined;
  if (p) {
    if (
      !Number.isInteger(p.width) ||
      !Number.isInteger(p.height) ||
      p.width < 1 ||
      p.width > 128 ||
      p.height < 1 ||
      p.height > 128 ||
      p.width * p.height > 8192 ||
      !Array.isArray(p.cells) ||
      p.cells.length !== p.width * p.height ||
      !Array.isArray(p.palette) ||
      p.palette.length < 1 ||
      p.palette.length > 512 ||
      !Number.isInteger(p.colorLimit) ||
      p.colorLimit < 1 ||
      p.colorLimit > 512
    )
      fail();
    const codes = new Set<string>();
    for (const c of p.palette) {
      if (
        !c ||
        typeof c.code !== "string" ||
        !c.code.length ||
        c.code.length > 40 ||
        ["__proto__", "constructor", "prototype"].includes(c.code) ||
        codes.has(c.code) ||
        !/^#[0-9a-f]{6}$/i.test(c.hex)
      )
        fail();
      codes.add(c.code);
    }
    if (
      p.cells.some(
        (c: unknown) => c !== null && (typeof c !== "string" || !codes.has(c)),
      )
    )
      fail();
    if (
      Object.keys(stats(p.cells).counts).length > p.colorLimit ||
      p.palette.length > p.colorLimit
    )
      fail();
    pattern = {
      ...(p.paletteId ? { paletteId: p.paletteId } : {}),
      width: p.width,
      height: p.height,
      cells: p.cells.slice(),
      palette: p.palette.map((c: any) => ({ code: c.code, hex: c.hex })),
      colorLimit: p.colorLimit,
      paletteName:
        typeof p.paletteName === "string"
          ? p.paletteName.slice(0, 200)
          : "导入色板",
    };
    if (p.paletteInfo) {
      const info: any = {};
      for (const key of [
        "brand",
        "series",
        "version",
        "source",
        "license",
        "note",
      ]) {
        if (
          typeof p.paletteInfo[key] !== "string" ||
          p.paletteInfo[key].length > 2000
        )
          fail();
        info[key] = p.paletteInfo[key];
      }
      pattern.paletteInfo = info;
    }
    if (p.constraints !== undefined)
      pattern.constraints = validateConstraints(p.constraints, p.colorLimit, constraintColors(p.paletteId, p.constraints));
    if (p.algorithm !== undefined) {
      if (typeof p.algorithm !== "string" || p.algorithm.length > 100) fail();
      pattern.algorithm = p.algorithm;
    }
    if (p.sampling !== undefined) {
      if (!["mean", "dominant"].includes(p.sampling)) fail();
      pattern.sampling = p.sampling;
    }
  }
  const resource = (v: any) => {
    if (v === undefined) return undefined;
    if (
      typeof v !== "string" ||
      v.length > 24_000_000 ||
      !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(v)
    )
      fail();
    return v as string;
  };
  const source = resource(raw.source),
    mask = resource(raw.mask);
  if (!pattern && !source) fail();
  if (mask && !source) fail();
  const points = raw.points ?? [];
  if (
    !Array.isArray(points) ||
    points.length > 1000 ||
    points.some(
      (p: any) =>
        !p ||
        ![p.x, p.y].every((v) => Number.isFinite(v) && v >= 0 && v <= 1536) ||
        ![0, 1].includes(p.label),
    )
  )
    fail();
  const box = raw.box;
  if (
    box !== undefined &&
    (!Array.isArray(box) ||
      box.length !== 4 ||
      !box.every((v) => Number.isFinite(v) && v >= 0 && v <= 1536) ||
      box[2] <= box[0] ||
      box[3] <= box[1])
  )
    fail();
  const locked = raw.locked ?? [];
  if (
    !Array.isArray(locked) ||
    locked.some(
      (c: any) =>
        typeof c !== "string" || !pattern?.palette.some((x) => x.code === c),
    )
  )
    fail();
  if (
    raw.step !== undefined &&
    (!Number.isInteger(raw.step) || raw.step < 1 || raw.step > 3)
  )
    fail();
  if (
    raw.tuning &&
    (!(GRID_WIDTHS as readonly number[]).includes(raw.tuning.width) ||
      !(COLOR_LIMITS as readonly number[]).includes(raw.tuning.colors) ||
      (raw.tuning.board !== undefined && !isBoardId(raw.tuning.board)))
  )
    fail();
  return {
    schemaVersion: 2,
    ...(raw.paletteId ? { paletteId: raw.paletteId } : {}),
    ...(raw.constraints
      ? {
          constraints: validateConstraints(
            raw.constraints,
            raw.tuning?.colors ?? 32,
            constraintColors(raw.paletteId ?? p?.paletteId, raw.constraints),
          ),
        }
      : {}),
    ...(typeof raw.normalization === "string"
      ? { normalization: raw.normalization.slice(0, 100) }
      : {}),
    pattern,
    source,
    mask,
    box: box === undefined ? undefined : [...box],
    points: points.map((p: any) => ({ x: p.x, y: p.y, label: p.label })),
    locked: [...new Set<string>(locked)],
    step: pattern && raw.step !== 2 ? (raw.step ?? 3) : 1,
    pitch: raw.pitch === 5 ? 5 : 2.6,
    selectionMode: raw.selectionMode === "object" ? "object" : "whole",
    selectionDirty: !!raw.selectionDirty,
    ...(raw.tuning
      ? { tuning: { width: raw.tuning.width, colors: raw.tuning.colors, ...(raw.tuning.board ? { board: raw.tuning.board } : {}) } }
      : {}),
  };
}
export function parseProject(text: string) {
  if (text.length > 50_000_000) throw Error("项目文件过大");
  let value: unknown;
  try { value = JSON.parse(text); }
  catch { throw Error("无法读取 JSON，请选择由豆影导出的项目文件"); }
  return validateProject(value);
}

function constraintColors(id: string | undefined, constraints: unknown) {
  const colors = getPalette(id ?? "legacy-mard220")?.colors;
  if (colors || !isDatabasePalette(id)) return colors;
  // Keep constraints in offline snapshots. The full catalogue is required for generation.
  const required = (constraints as { required?: unknown } | null)?.required;
  return Array.isArray(required)
    ? required.filter((c): c is string => typeof c === "string" && c.length > 0 && c.length <= 40)
      .map(code => ({ code, hex: "#000000" }))
    : [];
}
