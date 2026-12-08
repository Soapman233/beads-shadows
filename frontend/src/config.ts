export const GRID_WIDTHS = [32, 48, 64] as const;
export const COLOR_LIMITS = [8, 12, 16, 24, 32] as const;

export const BOARDS = {
  "29x29": { label: "单板", width: 29, height: 29 },
  "58x29": { label: "两板横拼", width: 58, height: 29 },
  "29x58": { label: "两板竖拼", width: 29, height: 58 },
  "58x58": { label: "四板方阵", width: 58, height: 58 },
} as const;
export type BoardId = keyof typeof BOARDS;
export type GridTarget = number | BoardId;
export function isBoardId(value: unknown): value is BoardId {
  return typeof value === "string" && Object.hasOwn(BOARDS, value);
}
