<script setup lang="ts">
import { computed, nextTick, watch, onMounted, onBeforeUnmount, ref } from "vue";
import { ArrowLeft, ChevronLeft, ChevronRight, Check } from "@lucide/vue";
import type { Pattern } from "./engine";
import type { ProjectStorage } from "./storage";

const props = defineProps<{ pattern: Pattern; projectId: string; storage: ProjectStorage }>();
defineEmits<{ close: [] }>();
const board = ref(0), filter = ref(""), marked = ref(new Set<number>());
const ready = ref(false), error = ref("");
const block = ref(16), focusedCell = ref<number>(), grid = ref<HTMLElement>();
const across = computed(() => Math.ceil(props.pattern.width / block.value));
const boards = computed(() => across.value * Math.ceil(props.pattern.height / block.value));
watch(block, () => { board.value = 0; });
const total = props.pattern.cells.filter(Boolean).length;
const colors = new Map(props.pattern.palette.map(c => [c.code, c.hex]));
const visible = computed(() => {
  const p = props.pattern, x0 = board.value % across.value * block.value, y0 = Math.floor(board.value / across.value) * block.value;
  const width = Math.min(block.value, p.width - x0), height = Math.min(block.value, p.height - y0);
  return { x0, y0, width, height, cells: Array.from({length: width * height}, (_,i) =>
    (Math.floor(i/width) + y0) * p.width + x0 + i % width) };
});
function eligible(index: number) {
  const code = props.pattern.cells[index];
  return !!code && (!filter.value || code === filter.value);
}
watch([visible, filter], () => {
  focusedCell.value = visible.value.cells.find(eligible);
}, { immediate: true });
async function moveFocus(event: KeyboardEvent, index: number) {
  const delta: Record<string,[number,number]> = {
    ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1],
  };
  if (!Object.hasOwn(delta, event.key)) return;
  event.preventDefault();
  const v = visible.value, [dx,dy] = delta[event.key];
  let x = index % props.pattern.width - v.x0, y = Math.floor(index / props.pattern.width) - v.y0;
  do {
    x += dx; y += dy;
    if (x < 0 || x >= v.width || y < 0 || y >= v.height) return;
    index = (v.y0 + y) * props.pattern.width + v.x0 + x;
  } while (!eligible(index));
  focusedCell.value = index;
  await nextTick();
  grid.value?.querySelector<HTMLButtonElement>('[data-index="' + index + '"]')?.focus();
}
const pending = new Set<number>();
let signature = "";
async function read() {
  try {
    if (!signature) {
      const { width, height, cells, palette } = props.pattern;
      const ordered = palette.map(c => [c.code,c.hex.toUpperCase()]).sort((a,b) => a[0].localeCompare(b[0], "en"));
      const bytes = new TextEncoder().encode(JSON.stringify([width,height,cells,ordered]));
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      signature = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("");
    }
    marked.value = new Set(await props.storage.makingMarks(props.projectId, signature));
    error.value = "";
    ready.value = true;
  } catch { error.value = "无法读取本机制作进度，请重试。"; }
}
onMounted(() => { void read(); window.addEventListener("focus", read); });
onBeforeUnmount(() => window.removeEventListener("focus", read));
async function toggle(index: number) {
  if (!ready.value || pending.has(index) || !props.pattern.cells[index]) return;
  pending.add(index);
  try {
    const marks = await props.storage.makingMarks(props.projectId, signature, { index, done: !marked.value.has(index) });
    marked.value = new Set(marks);
    error.value = "";
  } catch { error.value = "此颗进度保存失败，请重试。"; }
  finally { pending.delete(index); }
}
const coord = (i:number) => (Math.floor(i / props.pattern.width)+1) + " 行 " + (i % props.pattern.width+1) + " 列";
</script>
<template>
  <section class="making-panel panel">
    <div class="panel-heading"><h2>逐颗制作</h2><button @click="$emit('close')"><ArrowLeft :size="15"/> 返回编辑</button></div>
    <div class="making-content">
      <aside class="making-summary"><h3>制作进度</h3><strong>{{ marked.size }} <small>/ {{ total }} 颗</small></strong>
        <progress :max="total || 1" :value="marked.size"></progress>
        <p>{{ marked.size === total && total ? '这张图纸已经拼完。' : '点选已放好的豆子，再点一次可撤回。' }}</p>
        <label>每块格数<select v-model.number="block"><option v-for="n in [16,29,32]" :key="n" :value="n">{{ n }} × {{ n }} 格</option></select></label>
        <label>按色号查看<select v-model="filter"><option value="">全部色号</option><option v-for="c in pattern.palette" :key="c.code" :value="c.code">{{ c.code }}</option></select></label>
        <p>进度保存在本机，按项目和图纸版本分别记录。</p>
        <p v-if="error" role="alert">{{ error }} <button @click="read">重新读取</button></p>
      </aside>
      <div class="board-stage">
        <div class="board-heading"><button aria-label="上一块" :disabled="!board" @click="board--"><ChevronLeft :size="16"/></button>
          <span>分块 {{ board+1 }} / {{ boards }} · 第 {{ visible.y0+1 }}–{{ visible.y0+visible.height }} 行 · 第 {{ visible.x0+1 }}–{{ visible.x0+visible.width }} 列</span>
          <button aria-label="下一块" :disabled="board+1===boards" @click="board++"><ChevronRight :size="16"/></button></div>
        <div class="making-scroll"><div ref="grid" class="making-grid" :style="{'--cols': visible.width}" aria-label="分块制作图纸">
          <small v-for="col in visible.width" :key="'col'+col" class="bead-axis" :style="{gridColumn:col+1,gridRow:1}">{{ visible.x0+col }}</small>
          <small v-for="row in visible.height" :key="'row'+row" class="bead-axis" :style="{gridColumn:1,gridRow:row+1}">{{ visible.y0+row }}</small>
          <button v-for="i in visible.cells" :key="i" class="making-cell"
            :class="{done:marked.has(i),empty:!pattern.cells[i],muted:filter && filter!==pattern.cells[i]}"
             :style="{'--bead': colors.get(pattern.cells[i] || ''),gridColumn:i%pattern.width-visible.x0+2,gridRow:Math.floor(i/pattern.width)-visible.y0+2}"
            :data-index="i" :tabindex="i===focusedCell ? 0 : -1" @focus="focusedCell = i" @keydown="moveFocus($event, i)"
            :disabled="!ready || !pattern.cells[i] || !!(filter && filter!==pattern.cells[i])"
            :aria-pressed="marked.has(i)" :aria-label="coord(i) + ' ' + (pattern.cells[i] || '空格')" :title="coord(i)+' · '+(pattern.cells[i] || '空格')" @click="toggle(i)">
            <Check v-if="marked.has(i)" :size="13" :stroke-width="3"/>
          </button>
        </div></div>
      </div>
    </div>
  </section>
</template>
