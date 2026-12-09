import type { Pattern } from "./engine";

export type Piece = { id: number; count: number; firstCell: number };

/** Occupied cells join across an edge, regardless of their color. The largest piece is listed first. */
export function analyzePieces({ width, cells }: Pick<Pattern, "width" | "cells">) {
  const labels = new Uint16Array(cells.length);
  const queue = new Uint16Array(cells.length);
  const pieces: Piece[] = [];
  let largest = 0;
  for (let start = 0; start < cells.length; start++) {
    if (cells[start] === null || labels[start]) continue;
    const id = pieces.length + 1;
    let end = 1;
    queue[0] = start;
    labels[start] = id;
    function enqueue(index: number) {
      if (cells[index] === null || labels[index]) return;
      labels[index] = id;
      queue[end++] = index;
    }
    for (let head = 0; head < end; head++) {
      const index = queue[head], x = index % width;
      if (x > 0) enqueue(index - 1);
      if (x + 1 < width) enqueue(index + 1);
      if (index >= width) enqueue(index - width);
      if (index + width < cells.length) enqueue(index + width);
    }
    pieces.push({ id, firstCell: start, count: end });
    if (end > pieces[largest].count) largest = pieces.length - 1;
  }
  if (largest) pieces.unshift(pieces.splice(largest, 1)[0]);
  return { labels, pieces };
}
