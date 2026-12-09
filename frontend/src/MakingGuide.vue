<script setup lang="ts">
import { computed, nextTick, watch, onMounted, onBeforeUnmount, ref } from "vue";
import { ArrowLeft, ChevronLeft, ChevronRight, Check } from "@lucide/vue";
import type { Pattern } from "./engine";
import type { ProjectStorage, SavedProject } from "./storage";
import { chartSignatures, visibleMarks, type MakingQueue, type RemoteMarks } from "./makingProgress";
import { jsonRequest, platformApi, type AccountSession } from "./platformApi";

const props = defineProps<{ pattern: Pattern; projectId: string; storage: ProjectStorage;
  session: AccountSession; cloud?: SavedProject["cloud"]; disconnected: boolean }>();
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
const syncMessage = ref(""), retryNeeded = ref(false);
const cloud = props.session.user && !props.cloud?.pending ? props.cloud : undefined;
const signature = chartSignatures(props.pattern);
let disposed = false, syncing = false, dirty = false;
let poll: ReturnType<typeof setInterval> | undefined;
const lifetime = new AbortController();
function display(queue: MakingQueue) {
  if (!disposed) marked.value = visibleMarks(queue);
}
async function read() {
  try {
    const { local } = await signature;
    if (cloud) display(await props.storage.makingQueue(props.projectId, local, cloud.id, cloud.revision));
    else marked.value = new Set(await props.storage.makingMarks(props.projectId, local));
    error.value = "";
    ready.value = true;
    void sync();
  } catch { error.value = "无法读取本机制作进度，请重试。"; }
}
async function sync() {
  if (!cloud || disposed) return;
  if (props.disconnected || !navigator.onLine) {
    syncMessage.value = "进度保存在本机，联网后同步。";
    return;
  }
  if (syncing) { dirty = true; return; }
  syncing = true;
  retryNeeded.value = false;
  try {
    const { local, server } = await signature;
    const path = "/projects/" + cloud.id + "/versions/" + cloud.revision + "/making-marks?signature=" + server;
    const args = [props.projectId, local, cloud.id, cloud.revision] as const;
    do {
      dirty = false;
      const queue = await props.storage.makingQueue(...args);
      const batch = queue.pending.slice(0, 256);
      syncMessage.value = "正在同步逐颗进度…";
      const options = batch.length ? jsonRequest("PATCH", { device: queue.device, changes: batch }) : {};
      const snapshot = await platformApi<RemoteMarks>(path, { ...options, signal: lifetime.signal }, props.session);
      const merged = await props.storage.makingQueue(...args, { snapshot, acknowledged: batch.at(-1)?.sequence ?? 0 });
      display(merged);
      dirty ||= !!merged.pending.length;
    } while (dirty && !disposed);
    syncMessage.value = "已同步到账号 · 项目版本 " + cloud.revision;
  } catch (cause) {
    if (!disposed) {
      syncMessage.value = "进度已保存在本机。" + (cause instanceof Error ? cause.message : "账号同步待重试");
      retryNeeded.value = true;
    }
  } finally { syncing = false; }
}
function refreshVisible() { if (!document.hidden) void read(); }
watch(() => props.disconnected, () => void sync());
onMounted(() => {
  void read();
  window.addEventListener("focus", refreshVisible);
  if (cloud) {
    window.addEventListener("online", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    poll = setInterval(refreshVisible, 15000);
  }
});
onBeforeUnmount(() => {
  disposed = true; lifetime.abort();
  clearInterval(poll);
  window.removeEventListener("focus", refreshVisible);
  window.removeEventListener("online", refreshVisible);
  document.removeEventListener("visibilitychange", refreshVisible);
});
async function toggle(index: number) {
  if (!ready.value || pending.has(index) || !props.pattern.cells[index]) return;
  pending.add(index);
  try {
    const change = { index, done: !marked.value.has(index) };
    const { local } = await signature;
    if (cloud) {
      display(await props.storage.makingQueue(props.projectId, local, cloud.id, cloud.revision, { placement: change }));
      void sync();
    } else {
      marked.value = new Set(await props.storage.makingMarks(props.projectId, local, change));
    }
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
        <p v-if="cloud" role="status">{{ syncMessage || "正在读取制作进度…" }}
          <button v-if="retryNeeded" @click="sync">重试同步</button></p>
        <p v-else>{{ session.user ? "进度保存在本机。同步当前项目后可跨设备续拼。" : "进度保存在当前浏览器，再次打开这张图纸可继续制作。" }}</p>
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
