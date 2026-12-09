import type { Pattern } from "./engine";

export type Placement = { index: number; done: boolean };
export type QueuedPlacement = Placement & { sequence: number };
export type RemoteMarks = { marks: number[]; revision: number };
export type MakingQueue = {
  device: string; sequence: number; pending: QueuedPlacement[]; remote: RemoteMarks;
};

export function visibleMarks(queue: MakingQueue) {
  const marks = new Set(queue.remote.marks);
  for (const change of queue.pending) {
    if (change.done) marks.add(change.index);
    else marks.delete(change.index);
  }
  return marks;
}

export async function chartSignatures({ width, height, cells, palette }: Pattern) {
  const colors = palette.map(c => [c.code, c.hex.toUpperCase()]);
  async function digest(ordered: string[][]) {
    const bytes = new TextEncoder().encode(JSON.stringify([width, height, cells, ordered]));
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
  }
  // Keep the original English-collated key so existing local progress can be adopted.
  const legacy = [...colors].sort((a, b) => a[0].localeCompare(b[0], "en"));
  const canonical = [...colors].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  const [local, server] = await Promise.all([digest(legacy), digest(canonical)]);
  return { local, server };
}
