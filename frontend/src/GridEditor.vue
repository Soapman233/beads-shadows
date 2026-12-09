<script setup lang="ts">
import { computed, ref, watch, nextTick, onMounted, onBeforeUnmount } from "vue";
import { Pencil, PaintBucket, Pipette, SquareDashed, Hand } from "@lucide/vue";
import type { Pattern, GridSelection as Selection } from "./engine";
import { floodFill, inBounds, mirrorSelection, wholeGrid, type GridPoint as Point } from "./gridEdits";
import PieceCheck from "./PieceCheck.vue";
const props = defineProps<{ pattern: Pattern; chosen: string | null }>();
const emit = defineEmits<{
  stroke: [cells: (string | null)[]];
  pick: [code: string | null];
  selection: [rect: Selection | null];
  undo: [];
  redo: [];
}>();
const canvas = ref<HTMLCanvasElement>(),
  stage = ref<HTMLDivElement>();
const tools = [
  { id: "brush", label: "画笔", shortcut: "B", icon: Pencil },
  { id: "fill", label: "填充", shortcut: "F", icon: PaintBucket },
  { id: "pick", label: "吸色", shortcut: "I", icon: Pipette },
  { id: "select", label: "选区", shortcut: "V", icon: SquareDashed },
  { id: "pan", label: "移动", shortcut: "H", icon: Hand },
] as const;
type Tool = typeof tools[number]["id"];
const zoom = ref(1),
  tool = ref<Tool>("brush"),
  highlight = ref(""),
  selection = ref<Selection | null>(null);
const showLabels = ref(false), coarseGrid = ref(true);
const cursor = ref<Point>({ x: 0, y: 0 });
const keyboardCursor = ref(false);
const keyboardAnchor = ref<Point>();
const readout = computed(() => props.pattern.cells[cursor.value.y * props.pattern.width + cursor.value.x] ?? "空格");
const brushColor = computed(() => props.pattern.palette.find(c => c.code === props.chosen));
const colors = computed(() => new Map(props.pattern.palette.map(c => [c.code, c.hex])));
const bounds = computed(() => selection.value ?? wholeGrid(props.pattern));
const previousColor = ref<string>();
watch(() => props.chosen, code => { if (code) previousColor.value = code; }, { immediate: true });
// Same numbering as PrintView: actual used colors in the project palette order.
const used = computed(() => {
  const codes = new Set(props.pattern.cells);
  return props.pattern.palette.filter((c) => codes.has(c.code));
});
const symbols = computed(() => new Map(used.value.map((c, i) => [c.code, String(i + 1)])));
watch(used, list => {
  if (highlight.value && !list.some(color => color.code === highlight.value)) highlight.value = "";
});
let working: (string | null)[] | undefined,
  last: Point | undefined,
  anchor: Point | undefined;
let pan: number[] | undefined, pointer: number | undefined;
function draw() {
  const c = canvas.value;
  if (!c) return;
  const p = props.pattern;
  if (c.width !== p.width * 14) c.width = p.width * 14;
  if (c.height !== p.height * 14) c.height = p.height * 14;
  const ctx = c.getContext("2d")!,
    cells = working ?? p.cells;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.lineWidth = 0.6;
  for (let i = 0; i < cells.length; i++) {
    ctx.globalAlpha =
      highlight.value && cells[i] !== highlight.value ? 0.25 : 1;
    ctx.fillStyle = colors.value.get(cells[i] ?? "") ?? "#edf0ea";
    ctx.fillRect((i % p.width) * 14, Math.floor(i / p.width) * 14, 14, 14);
    ctx.strokeStyle = "#0002";
    ctx.strokeRect((i % p.width) * 14, Math.floor(i / p.width) * 14, 14, 14);
  }
  ctx.globalAlpha = 1;
  if (coarseGrid.value) {
    // Grid strength is independent of cell highlighting and never changes cells.
    for (let axis = 0; axis < 2; axis++) {
      const count = axis === 0 ? p.width : p.height;
      for (let n = 5; n < count; n += 5) {
        ctx.beginPath();
        ctx.strokeStyle = n % 10 === 0 ? "#111b" : "#1116";
        ctx.lineWidth = n % 10 === 0 ? 1.4 : 0.8;
        if (axis === 0) { ctx.moveTo(n * 14, 0); ctx.lineTo(n * 14, c.height); }
        else { ctx.moveTo(0, n * 14); ctx.lineTo(c.width, n * 14); }
        ctx.stroke();
      }
    }
  }
  if (showLabels.value && zoom.value >= 1.5) {
    ctx.font = "bold 8px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.5;
    for (let i = 0; i < cells.length; i++) {
      const code = cells[i], text = code === null ? "×" : symbols.value.get(code);
      if (!text) continue;
      const x = (i % p.width) * 14 + 7, y = Math.floor(i / p.width) * 14 + 7;
      // White halo plus black lettering remains readable on any bead color.
      ctx.strokeStyle = "#fff";
      ctx.strokeText(text, x, y, 12);
      ctx.fillStyle = "#111";
      ctx.fillText(text, x, y, 12);
    }
  }
  if (selection.value) {
    const [x0, y0, x1, y1] = selection.value;
    ctx.strokeStyle = "#d96b00";
    ctx.lineWidth = 2;
    ctx.strokeRect(
      x0 * 14 + 1,
      y0 * 14 + 1,
      (x1 - x0 + 1) * 14 - 2,
      (y1 - y0 + 1) * 14 - 2,
    );
  }
}
function pos(e: PointerEvent): Point | null {
  const rect = canvas.value!.getBoundingClientRect();
  if (
    !rect.width ||
    !rect.height ||
    e.clientX < rect.left ||
    e.clientX >= rect.right ||
    e.clientY < rect.top ||
    e.clientY >= rect.bottom
  )
    return null;
  return {
    x: Math.floor(((e.clientX - rect.left) * props.pattern.width) / rect.width),
    y: Math.floor(
      ((e.clientY - rect.top) * props.pattern.height) / rect.height,
    ),
  };
}
let frame = 0;
function scheduleDraw() {
  if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); });
}
function paint(e: PointerEvent) {
  const p = pos(e);
  if (!p) {
    last = undefined;
    return;
  }
  const a = last ?? p,
    n = Math.max(Math.abs(p.x - a.x), Math.abs(p.y - a.y), 1);
  for (let i = 0; i <= n; i++) {
    const x = Math.round(a.x + ((p.x - a.x) * i) / n),
      y = Math.round(a.y + ((p.y - a.y) * i) / n);
    if (inBounds({ x, y }, bounds.value)) working![y * props.pattern.width + x] = props.chosen;
  }
  last = p;
  scheduleDraw();
}
function end(commit = false) {
  const cells = working,
    id = pointer;
  working = undefined;
  last = undefined;
  pan = undefined;
  anchor = undefined;
  pointer = undefined;
  if (id !== undefined && canvas.value?.hasPointerCapture(id))
    canvas.value.releasePointerCapture(id);
  if (commit && cells && cells.some((v, i) => v !== props.pattern.cells[i]))
    emit("stroke", cells);
  draw();
}
function down(e: PointerEvent) {
  if (!e.isPrimary || e.button !== 0 || pointer !== undefined) return;
  const p = pos(e);
  if (!p) return;
  canvas.value!.focus({ preventScroll: true });
  cursor.value = p;
  keyboardCursor.value = false;
  keyboardAnchor.value = undefined;
  if (tool.value === "fill") {
    fillAt(p);
    return;
  }
  if (tool.value === "pick") {
    emit("pick", props.pattern.cells[p.y * props.pattern.width + p.x]);
    tool.value = "brush";
    return;
  }
  pointer = e.pointerId;
  canvas.value!.setPointerCapture(pointer);
  if (tool.value === "pan")
    pan = [
      e.clientX,
      e.clientY,
      stage.value!.scrollLeft,
      stage.value!.scrollTop,
    ];
  else if (tool.value === "select") {
    anchor = p;
    selection.value = [p.x, p.y, p.x, p.y];
    emit("selection", selection.value);
    draw();
  } else {
    working = props.pattern.cells.slice();
    paint(e);
  }
}
function move(e: PointerEvent) {
  if (e.isPrimary) {
    const point = pos(e);
    if (point) cursor.value = point;
    keyboardCursor.value = false;
  }
  if (e.pointerId !== pointer) return;
  if (pan) {
    stage.value!.scrollLeft = pan[2] + pan[0] - e.clientX;
    stage.value!.scrollTop = pan[3] + pan[1] - e.clientY;
  } else if (anchor) {
    const p = pos(e);
    if (p) {
      selection.value = [
        Math.min(anchor.x, p.x),
        Math.min(anchor.y, p.y),
        Math.max(anchor.x, p.x),
        Math.max(anchor.y, p.y),
      ];
      emit("selection", selection.value);
      draw();
    }
  } else if (working) paint(e);
}
function up(e: PointerEvent) {
  if (e.pointerId === pointer) {
    move(e);
    end(true);
  }
}
function cancel(e: PointerEvent) {
  if (e.pointerId === pointer) end();
}
function clearSelection() {
  selection.value = null;
  keyboardAnchor.value = undefined;
  emit("selection", null);
  draw();
}
async function locatePiece(index: number) {
  if (pointer !== undefined) return;
  const point = { x: index % props.pattern.width, y: Math.floor(index / props.pattern.width) };
  cursor.value = point;
  zoom.value = Math.max(1.5, zoom.value);
  await nextTick();
  const el = stage.value, c = canvas.value;
  if (!el || !c) return;
  c.focus({ preventScroll: true });
  keyboardCursor.value = true;
  el.scrollIntoView({ block: "nearest" });
  const rect = c.getBoundingClientRect(), frame = el.getBoundingClientRect();
  el.scrollBy(
    rect.left + (point.x + .5) * rect.width / props.pattern.width - frame.left - el.clientWidth / 2,
    rect.top + (point.y + .5) * rect.height / props.pattern.height - frame.top - el.clientHeight / 2,
  );
}
function fillAt(p: Point) {
  const cells = floodFill(props.pattern, p, props.chosen, bounds.value);
  if (cells !== props.pattern.cells) emit("stroke", cells);
}
function mirror(axis: "horizontal" | "vertical") {
  if (!selection.value) return;
  const cells = mirrorSelection(props.pattern, selection.value, axis);
  if (cells !== props.pattern.cells) emit("stroke", cells);
}
function selectTool(id: Tool) {
  tool.value = id;
  keyboardAnchor.value = undefined;
  canvas.value?.focus({ preventScroll: true });
}
function applyAtCursor() {
  const p = cursor.value, i = p.y * props.pattern.width + p.x;
  if (tool.value === "select") {
    const start = keyboardAnchor.value ?? p;
    selection.value = [Math.min(start.x,p.x), Math.min(start.y,p.y), Math.max(start.x,p.x), Math.max(start.y,p.y)];
    keyboardAnchor.value = keyboardAnchor.value ? undefined : p;
    emit("selection", selection.value);
    draw();
  } else if (tool.value === "pick") {
    emit("pick", props.pattern.cells[i]);
    selectTool("brush");
  } else if (tool.value === "fill") fillAt(p);
  else if (tool.value === "brush" && inBounds(p, bounds.value) && props.pattern.cells[i] !== props.chosen) {
    const cells = props.pattern.cells.slice();
    cells[i] = props.chosen;
    emit("stroke", cells);
  }
}
function keyboard(e: KeyboardEvent) {
  if (e.isComposing || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === "escape") {
    end();
    clearSelection();
    return;
  }
  if (pointer !== undefined) return;
  if (e.ctrlKey || e.metaKey) {
    if (key !== "z" && key !== "y") return;
    e.preventDefault();
    if (key === "y" || e.shiftKey) emit("redo");
    else emit("undo");
    return;
  }
  const direction: Record<string, [number, number]> = {
    arrowleft: [-1,0], arrowright: [1,0], arrowup: [0,-1], arrowdown: [0,1],
  };
  const delta = direction[key];
  if (delta) {
    e.preventDefault();
    cursor.value = {
      x: Math.min(props.pattern.width - 1, Math.max(0, cursor.value.x + delta[0])),
      y: Math.min(props.pattern.height - 1, Math.max(0, cursor.value.y + delta[1])),
    };
    keyboardCursor.value = true;
    void nextTick(() => {
      const rect = canvas.value!.getBoundingClientRect(), el = stage.value!, view = el.getBoundingClientRect();
      const size = 14 * zoom.value;
      const x = rect.left + cursor.value.x * size - view.left, y = rect.top + cursor.value.y * size - view.top;
      el.scrollBy(x < 0 ? x : Math.max(0, x + size - el.clientWidth), y < 0 ? y : Math.max(0, y + size - el.clientHeight));
    });
  } else if (key === "enter" || key === " ") {
    e.preventDefault();
    keyboardCursor.value = true;
    if (!e.repeat) applyAtCursor();
  } else if (key === "e") {
    emit("pick", null);
    selectTool("brush");
  } else {
    const next = tools.find(item => item.shortcut.toLowerCase() === key);
    if (next?.id === "brush" && props.chosen === null) {
      const previous = previousColor.value;
      emit("pick", previous && colors.value.has(previous) ? previous : props.pattern.palette[0]?.code ?? null);
    }
    if (next) selectTool(next.id);
  }
}
let deferredFit = false;
let stageObserver: ResizeObserver | undefined;
function fit() {
  const el = stage.value;
  if (!el || !el.clientWidth) {
    // Cloud and gallery imports may mount the editor before its screen is visible.
    deferredFit = true;
    return;
  }
  deferredFit = false;
  zoom.value = Math.max(
    0.1,
    Math.min(
      1,
      (el.clientWidth - 32) / (props.pattern.width * 14),
      (Math.min(window.innerHeight * .58, 600) - 32) / (props.pattern.height * 14),
    ),
  );
  el.scrollTop = 0;
  el.scrollLeft = 0;
}
watch(tool, () => end());
watch(
  () => props.pattern,
  () => {
    end();
    void nextTick(draw);
  },
);
watch([() => props.pattern.width, () => props.pattern.height], () => {
  cursor.value = { x: 0, y: 0 };
  clearSelection();
  fit();
});
watch([highlight, showLabels, coarseGrid, zoom], draw);
onMounted(() => {
  fit();
  draw();
  if (stage.value) {
    stageObserver = new ResizeObserver(() => { if (deferredFit) fit(); });
    stageObserver.observe(stage.value);
  }
});
onBeforeUnmount(() => { stageObserver?.disconnect(); end(); cancelAnimationFrame(frame); });
</script>
<template>
  <section class="bead-editor" aria-label="图纸编辑工具">
    <div class="editor-bar">
      <div class="mode-tools" role="group" aria-label="编辑工具">
        <button v-for="item in tools" :key="item.id" type="button"
          :class="{ 'is-current': tool === item.id }" :aria-pressed="tool === item.id"
          :title="item.label + ' (' + item.shortcut + ')'" @click="selectTool(item.id)">
          <component :is="item.icon" :size="14" aria-hidden="true" />{{ item.label }} <kbd>{{ item.shortcut }}</kbd>
        </button>
      </div>
      <div class="zoom-tools" role="group" aria-label="画布缩放">
        <button aria-label="缩小" :disabled="zoom <= 0.1" @click="zoom = Math.max(0.1, zoom - 0.25)">−</button>
        <button class="zoom-value" title="重置为 100%" @click="zoom = 1">{{ Math.round(zoom * 100) }}%</button>
        <button aria-label="放大" :disabled="zoom >= 4" @click="zoom = Math.min(4, zoom + 0.25)">＋</button>
        <button @click="fit">适应</button>
      </div>
    </div>
    <div v-if="selection" class="selection-tools">
      <b>选区 {{ selection[2] - selection[0] + 1 }} × {{ selection[3] - selection[1] + 1 }}</b>
      <button @click="mirror('horizontal')">左右翻转</button>
      <button @click="mirror('vertical')">上下翻转</button>
      <button @click="clearSelection">清除选区</button>
    </div>
    <div class="grid-scroll" ref="stage">
      <div class="bead-board" :style="{width: pattern.width * 14 * zoom + 'px', height: pattern.height * 14 * zoom + 'px'}">
        <canvas ref="canvas" tabindex="0" aria-label="图纸编辑画布，方向键定位，回车应用工具"
          :style="{ cursor: tool === 'pan' ? 'grab' : 'crosshair' }"
          @keydown="keyboard" @focus="keyboardCursor = true" @blur="keyboardCursor = false" @pointerdown="down" @pointermove="move"
          @pointerup="up" @pointercancel="cancel" @lostpointercapture="cancel" />
        <i v-if="keyboardCursor" class="cell-cursor" aria-hidden="true"
          :style="{left: cursor.x * 14 * zoom + 'px', top: cursor.y * 14 * zoom + 'px', width: 14 * zoom + 'px', height: 14 * zoom + 'px'}" />
      </div>
    </div>
    <div class="editor-readout">
      <span><i :style="{ background: brushColor?.hex ?? 'transparent' }"></i>当前 {{ chosen ?? '橡皮擦' }}</span>
      <output :aria-live="keyboardCursor ? 'polite' : 'off'">第 {{ cursor.y + 1 }} 行 · 第 {{ cursor.x + 1 }} 列 · {{ readout }}</output>
    </div>
    <div class="view-tools">
      <label><input type="checkbox" v-model="coarseGrid" />粗网格</label>
      <label><input type="checkbox" v-model="showLabels" />格内标记</label>
      <select v-model="highlight" aria-label="高亮颜色">
        <option value="">全部颜色</option>
        <option v-for="c in used" :key="c.code" :value="c.code">{{ c.code }}</option>
      </select>
      <button v-if="showLabels && zoom < 1.5" @click="zoom = 1.5">放大至 150% 查看标记</button>
    </div>
    <details v-if="showLabels"><summary>标记图例 · {{ used.length }} 色</summary>
      <div class="legend"><span v-for="c in used" :key="c.code">{{ symbols.get(c.code) }} = {{ c.code }}</span><span>× = 空格</span></div>
    </details>
    <PieceCheck :pattern="pattern" editable @locate="locatePiece" />
    <details><summary>画布操作</summary>
      <p>填充会替换上下左右相连的同色格。建立选区后，画笔和填充只修改选区内的格子。</p>
      <p>聚焦画布后，方向键定位，Enter 应用工具。按 V 后用 Enter 指定选区两个角。E 切换橡皮，Esc 清除选区。Ctrl / ⌘ + Z 撤销，加 Shift 重做。</p>
    </details>
  </section>
</template>
<style scoped>
.bead-editor { align-self: start; min-width: 0; border: 1px solid #d8dbd5; border-radius: 12px; overflow: hidden; background: white; }
.editor-bar, .selection-tools, .view-tools, .editor-readout, .mode-tools, .zoom-tools, .legend { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.editor-bar, .view-tools, .selection-tools { padding: 10px 12px; }
.editor-bar, .editor-readout { justify-content: space-between; }
.bead-editor button { font: inherit; font-size: 12px; padding: 5px 8px; border-radius: 6px; }
.mode-tools button { display: inline-flex; align-items: center; gap: 5px; border: 1px solid transparent; background: transparent; }
.mode-tools .is-current { background: var(--studio-ink, #243b35); color: white; }
kbd { font: 10px ui-monospace, monospace; opacity: .72; }
.zoom-tools { gap: 2px; }
.zoom-tools button { border: none; background: #f0f2ef; }
.zoom-value { min-width: 47px; font-variant-numeric: tabular-nums; }
.selection-tools { background: #f2f1e5; color: #484331; font-size: 12px; }
.bead-editor .grid-scroll { max-height: min(60vh, 650px); padding: 16px; overflow: auto; border-radius: 0; background-color: #e8eae6; background-image: radial-gradient(#bec6bd 1px, transparent 1px); background-size: 10px 10px; }
.bead-board { position: relative; margin: auto; box-shadow: 0 1px 7px #34483a25; }
.bead-board canvas { display: block; width: 100%; height: 100%; max-width: none; touch-action: none; image-rendering: pixelated; }
.bead-board canvas:focus-visible { outline: 2px solid #35695b; outline-offset: 3px; }
.cell-cursor { position: absolute; pointer-events: none; box-shadow: inset 0 0 0 1px white, inset 0 0 0 3px #151515; }
.editor-readout { padding: 8px 12px; border-bottom: 1px solid #e4e7e2; color: #394c45; font-size: 12px; font-variant-numeric: tabular-nums; }
.editor-readout span, .view-tools label { display: inline-flex; align-items: center; gap: 5px; }
.editor-readout i { width: 13px; height: 13px; border: 1px solid #9caaa1; border-radius: 3px; }
.view-tools { font-size: 12px; gap: 12px; }
.bead-editor details { margin: 0 12px 10px; color: #495950; font-size: 12px; }
.bead-editor summary { cursor: pointer; }
.legend { margin-top: 8px; gap: 6px 12px; }
@media(max-width: 600px) { kbd { display: none; } .editor-bar, .view-tools, .selection-tools { padding: 8px; } .bead-editor button { min-height: 34px; } }
</style>
