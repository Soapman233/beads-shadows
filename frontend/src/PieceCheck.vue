<script setup lang="ts">
import { computed, ref, watch, watchEffect } from "vue";
import type { Pattern } from "./engine";
import { analyzePieces } from "./connectivity";

const props = defineProps<{ pattern: Pattern; editable?: boolean }>();
const emit = defineEmits<{ locate: [index: number] }>();
const opened = ref(false), selected = ref(0), canvas = ref<HTMLCanvasElement>();
const analysis = computed(() => opened.value ? analyzePieces(props.pattern) : undefined);
const pieces = computed(() => analysis.value?.pieces ?? []);
const piece = computed(() => pieces.value[selected.value]);
watch(analysis, (next, previous) => {
  // Keep the user's location across edits when this piece still exists separately.
  const anchor = previous?.pieces[selected.value]?.firstCell;
  const same = anchor !== undefined ? next?.pieces.findIndex(p => p.id === next.labels[anchor]) : -1;
  selected.value = same !== undefined && same > 0 ? same : (next && next.pieces.length > 1 ? 1 : 0);
}, { flush: "sync" });

watchEffect(() => {
  const el = canvas.value, result = analysis.value, active = piece.value;
  if (!el || !result || !active) return;
  const { width, height } = props.pattern;
  const pitch = Math.min(60, Math.floor(1024 / Math.max(width, height)));
  el.width = width * pitch;
  el.height = height * pitch;
  const ctx = el.getContext("2d");
  if (!ctx) return;
  for (let i = 0; i < result.labels.length; i++) {
    const id = result.labels[i];
    if (!id) continue;
    const x = i % width * pitch, y = Math.floor(i / width) * pitch;
    ctx.fillStyle = id === active.id ? "#9d4125" : "#aaa0b2";
    ctx.fillRect(x, y, pitch, pitch);
    if (id === active.id) {
      ctx.strokeStyle = "#fff5de";
      ctx.lineWidth = Math.max(1, pitch * .08);
      ctx.strokeRect(x + ctx.lineWidth / 2, y + ctx.lineWidth / 2, pitch - ctx.lineWidth, pitch - ctx.lineWidth);
    }
  }
});
function pickOnMap(event: MouseEvent) {
  const rect = canvas.value!.getBoundingClientRect();
  const x = Math.floor((event.clientX - rect.left) * props.pattern.width / rect.width);
  const y = Math.floor((event.clientY - rect.top) * props.pattern.height / rect.height);
  if (x < 0 || x >= props.pattern.width || y < 0 || y >= props.pattern.height) return;
  const id = analysis.value?.labels[y * props.pattern.width + x];
  const index = pieces.value.findIndex(p => p.id === id);
  if (index >= 0) selected.value = index;
}
</script>
<template>
  <details class="piece-check" @toggle="opened = ($event.currentTarget as HTMLDetailsElement).open">
    <summary>单件连通检查</summary>
    <div v-if="opened" class="piece-body">
      <p role="status" class="piece-status">{{ !pieces.length ? '图纸里还没有豆子。' : pieces.length === 1
        ? '所有豆子上下左右相连，构成 1 个部件。' : '图案分为 ' + pieces.length + ' 个独立部件。' }}</p>
      <template v-if="pieces.length > 1 && piece">
        <p>做成单件时，请用豆子从边缘接通各块。对角相接算作两块，多件套可保留分件。</p>
        <div class="piece-map">
          <canvas ref="canvas" role="img" :aria-label="'部件分布图，高亮第 ' + (selected + 1) + ' 块'" @click="pickOnMap"></canvas>
        </div>
        <div class="piece-controls">
          <button type="button" aria-label="上一部件" :disabled="selected === 0" @click="selected--">上一块</button>
          <span>部件 {{ selected + 1 }} / {{ pieces.length }}</span>
          <button type="button" aria-label="下一部件" :disabled="selected + 1 === pieces.length" @click="selected++">下一块</button>
        </div>
        <p aria-live="polite">高亮 {{ piece.count }} 颗 · 起点第 {{ Math.floor(piece.firstCell / pattern.width) + 1 }} 行，第 {{ piece.firstCell % pattern.width + 1 }} 列</p>
        <button v-if="editable" type="button" @click="emit('locate', piece.firstCell)">在编辑画布中定位</button>
      </template>
    </div>
  </details>
</template>
<style scoped>
.piece-check { margin: 10px 0 0; border-top: 1px solid #ded8de; color: #403b44; }
.piece-check > summary { width: fit-content; padding: 8px 0 3px; font-size: 13px; font-weight: 650; }
.piece-body { display: grid; justify-items: start; gap: 8px; padding: 5px 0 8px; }
.piece-body p { margin: 0; font-size: 12px; }
.piece-status { font-weight: 650; }
.piece-map { width: 100%; padding: 10px; display: grid; place-items: center; background-color: #f4f0f5; border-radius: 7px; }
.piece-map canvas { display: block; width: auto; height: auto; max-width: 100%; max-height: 184px; cursor: crosshair; image-rendering: pixelated; }
.piece-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 12px; }
.piece-body button { font-size: 12px; padding: 4px 9px; min-height: 32px; }
</style>
