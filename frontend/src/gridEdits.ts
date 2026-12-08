import type { GridSelection, Pattern } from "./engine";

export type GridPoint = { x: number; y: number };
type Grid = Pick<Pattern, "width" | "height" | "cells">;

export function inBounds(point: GridPoint, bounds: GridSelection) {
  return point.x >= bounds[0] && point.x <= bounds[2] && point.y >= bounds[1] && point.y <= bounds[3];
}

export function wholeGrid(grid: Grid): GridSelection {
  return [0, 0, grid.width - 1, grid.height - 1];
}

/** A bucket stroke only crosses horizontal/vertical edges of the source color. */
export function floodFill(grid: Grid, start: GridPoint, color: string | null, bounds = wholeGrid(grid)) {
  if (!inBounds(start, bounds)) return grid.cells;
  const seed = start.y * grid.width + start.x;
  const source = grid.cells[seed];
  if (source === color) return grid.cells;
  const cells = grid.cells.slice();
  const pending = [seed];
  cells[seed] = color;
  function enqueue(index: number) {
    if (cells[index] !== source) return;
    cells[index] = color;
    pending.push(index);
  }
  while (pending.length > 0) {
    const index = pending.pop()!;
    const x = index % grid.width, y = Math.floor(index / grid.width);
    if (x > bounds[0]) enqueue(index - 1);
    if (x < bounds[2]) enqueue(index + 1);
    if (y > bounds[1]) enqueue(index - grid.width);
    if (y < bounds[3]) enqueue(index + grid.width);
  }
  return cells;
}

export function mirrorSelection(grid: Grid, bounds: GridSelection, axis: "horizontal" | "vertical") {
  const [left, top, right, bottom] = bounds;
  const cells = grid.cells.slice();
  let changed = false;
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const fromX = axis === "horizontal" ? left + right - x : x;
      const fromY = axis === "vertical" ? top + bottom - y : y;
      const index = y * grid.width + x;
      cells[index] = grid.cells[fromY * grid.width + fromX];
      if (cells[index] !== grid.cells[index]) changed = true;
    }
  }
  return changed ? cells : grid.cells;
}
