import { getPalette } from "./palettes/catalog";
import { isBoardId } from "./config";
import { generateConstrainedPattern } from "./constraints";
import {
  generateCandidates,
  generatePattern,
  generateRefinedPattern,
  generateSizedCandidate,
} from "./engine";
self.onmessage = ({ data: v }) => {
  try {
    const palette = v.palette ?? getPalette(v.paletteId ?? "legacy-mard220");
    if (!palette?.available) throw Error("所选色卡当前不可用");
    const colors = palette.colors;
    const pixels = new Uint8ClampedArray(v.pixels),
      mask = new Uint8Array(v.mask);
    let result: ReturnType<typeof generateCandidates>;
    const source = [pixels, v.width, v.height, mask] as const;
    if (v.mode === "preview") {
      const preview = generateSizedCandidate(...source, v.n, v.k, colors);
      result = [{ label: "预览", ...preview }];
    } else if (v.constraints) {
      result = [
        { label: "默认（同条件）", pattern: generatePattern(...source, v.n, v.k, colors, "mean") },
        { label: "细节方案", pattern: generateConstrainedPattern(...source, v.n, v.k, v.constraints, colors) },
      ];
    } else if (v.mode === "custom") {
      result = [
        { label: "平滑", pattern: generatePattern(...source, v.n, v.k, colors, "mean") },
        { label: "色块", pattern: generatePattern(...source, v.n, v.k, colors, "dominant") },
        { label: "优化候选", pattern: generateRefinedPattern(...source, v.n, v.k, colors) },
      ];
    } else {
      result = generateCandidates(...source, colors);
    }
    self.postMessage({ id: v.id, result: result.map(candidate => ({
      ...candidate,
      ...(v.mode === "custom" && isBoardId(v.n) ? { board: v.n } : {}),
      pattern: {...candidate.pattern, paletteId: palette.id, paletteName: palette.name, paletteInfo: {...palette.info}},
    })) });
  } catch (e) {
    self.postMessage({ id: v.id, error: (e as Error).message });
  }
};
