<script setup lang="ts">
import { ref, watchEffect } from "vue";
import type { Pattern } from "./engine";

const props = defineProps<{ pattern: Pattern; title: string; maxEdge?: number }>();
const canvas = ref<HTMLCanvasElement>();
watchEffect(() => {
  const view = canvas.value, p = props.pattern;
  if (!view) return;
  const unit = props.maxEdge ? Math.max(1, Math.min(14, Math.floor(props.maxEdge / Math.max(p.width, p.height)))) : 14;
  view.width = unit * p.width;
  view.height = unit * p.height;
  const ctx = view.getContext("2d")!;
  const tiles = new Map<string, HTMLCanvasElement>();
  for (const color of p.palette) {
    const tile = document.createElement("canvas");
    tile.width = tile.height = unit;
    const pen = tile.getContext("2d")!;
    pen.scale(unit / 14, unit / 14);
    pen.fillStyle = color.hex;
    pen.beginPath(); pen.arc(7, 7, 6.9, 0, 2 * Math.PI); pen.fill();
    const light = pen.createLinearGradient(2, 0, 11, 14);
    light.addColorStop(0, "#ffffff8c"); light.addColorStop(.38, "#ffffff08"); light.addColorStop(1, "#00000048");
    pen.fillStyle = light; pen.fill();
    pen.fillStyle = "#00000060";
    pen.beginPath(); pen.arc(7, 7, 2.55, 0, 2 * Math.PI); pen.fill();
    pen.fillStyle = "#ffffff5c"; pen.fillRect(3, 2.4, 3, 1);
    tiles.set(color.code, tile);
  }
  p.cells.forEach((code, i) => {
    const tile = code && tiles.get(code);
    if (tile) ctx.drawImage(tile, (i % p.width) * unit, Math.floor(i / p.width) * unit);
  });
});
</script>
<template><canvas ref="canvas" class="bead-art" role="img" :aria-label="title + '拼豆图案'" /></template>
