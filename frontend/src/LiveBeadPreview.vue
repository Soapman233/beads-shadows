<script setup lang="ts">
import { computed, ref, toRaw, watch, watchEffect } from "vue";
import { Grid2X2, Image as ImageIcon, ZoomIn, ZoomOut } from "@lucide/vue";
import { stats, type Pattern } from "./engine";
import { drawBeadChart, drawBeadScene } from "./beadScene";
import PieceCheck from "./PieceCheck.vue";

const props = defineProps<{ pattern: Pattern }>();
const chart = ref(false), zoomed = ref(false), selected = ref("");
const sceneCanvas = ref<HTMLCanvasElement>(), chartCanvas = ref<HTMLCanvasElement>();
const scrollArea = ref<HTMLDivElement>();
const aspect = computed(() => Math.max(1.15, Math.min(1.65, props.pattern.width / props.pattern.height)));
const inventory = computed(() => stats(props.pattern.cells));
const colors = computed(() => props.pattern.palette.filter(color => inventory.value.counts[color.code])
  .sort((a, b) => inventory.value.counts[b.code] - inventory.value.counts[a.code]));
watch(() => props.pattern, () => {
  selected.value = "";
  zoomed.value = false;
});
watch(zoomed, (zoom) => {
  const area = scrollArea.value;
  if (area) area.scrollTo(zoom ? (area.scrollWidth - area.clientWidth) / 2 : 0,
    zoom ? (area.scrollHeight - area.clientHeight) / 2 : 0);
}, { flush: "post" });
watchEffect(() => {
  if (sceneCanvas.value) drawBeadScene(sceneCanvas.value, toRaw(props.pattern), aspect.value);
});
watchEffect(() => {
  if (chartCanvas.value) drawBeadChart(chartCanvas.value, toRaw(props.pattern), selected.value);
});
</script>
<template>
  <figure class="bead-proof">
    <div class="proof-toolbar">
      <div class="proof-tabs" role="group" aria-label="预览视图">
        <button type="button" :aria-pressed="!chart" @click="chart=false"><ImageIcon :size="14"/>成品效果</button>
        <button type="button" :aria-pressed="chart" @click="chart=true"><Grid2X2 :size="14"/>色号图纸</button>
      </div>
      <button class="proof-zoom" type="button" :aria-pressed="zoomed" :aria-label="zoomed ? '显示全图' : '放大细节'" :title="zoomed ? '显示全图' : '放大细节'"
        @click="zoomed=!zoomed"><ZoomOut v-if="zoomed" :size="16"/><ZoomIn v-else :size="16"/></button>
    </div>
    <div class="proof-frame" :style="{aspectRatio:aspect}">
      <div ref="scrollArea" class="proof-scroll" :class="{enlarged:zoomed}" :tabindex="zoomed ? 0 : -1" role="region" aria-label="拼豆预览画面">
        <div class="proof-sheet" :class="{'chart-view':chart}">
          <canvas v-if="chart" ref="chartCanvas" role="img" aria-label="拼豆色号图纸预览"></canvas>
          <canvas v-else ref="sceneCanvas" role="img" aria-label="拼豆成品预览"></canvas>
        </div>
      </div>
    </div>
    <figcaption class="proof-counts">
      <strong>{{ pattern.width }} × {{ pattern.height }} 格</strong>
      <span>{{ inventory.total.toLocaleString("zh-CN") }} 颗</span>
      <span>{{ colors.length }} 色</span>
    </figcaption>
    <div v-if="chart" class="proof-colors" role="group" aria-label="高亮预览色号">
      <button v-for="color in colors" :key="color.code" type="button" :aria-label="'高亮 '+color.code" :aria-pressed="selected===color.code"
        :title="color.code+' · '+inventory.counts[color.code]+' 颗'" @click="selected=selected===color.code ? '' : color.code">
        <i :style="{backgroundColor:color.hex}" aria-hidden="true"></i>{{ color.code }}
      </button>
    </div>
    <p v-if="chart && selected" role="status" class="proof-highlight">{{ selected }} · {{ inventory.counts[selected] }} 颗</p>
    <PieceCheck :pattern="pattern"/>
  </figure>
</template>
<style scoped>
.bead-proof { margin:0; min-width:0; color:var(--ink,#211e24); }
.proof-toolbar { display:flex; align-items:center; justify-content:space-between; gap:5px; margin-bottom:8px; flex-wrap:wrap; }
.proof-tabs { display:inline-flex; gap:2px; border:1px solid #d5ceda; border-radius:7px; padding:2px; background:#f1edf4; }
.proof-tabs button,.proof-zoom,.proof-colors button { min-height:30px; font-size:12px; border-radius:5px; }
.proof-tabs button { gap:5px; padding:4px 7px; border:0; color:#544d58; background:transparent; }
.proof-tabs button[aria-pressed=true] { background:#29242e; color:white; }
.proof-tabs button:hover:not([aria-pressed=true]) { background:#e3d9eb; }
.proof-zoom { width:31px; height:31px; padding:0; background:#faf8fc; border:1px solid #d5ceda; }
.proof-zoom[aria-pressed=true] { background:#ddd2e9; border-color:#92859c; }
.proof-frame { position:relative; width:100%; overflow:hidden; border:1px solid #d8cfe0; border-radius:9px; background:#e4d2f1; }
.proof-scroll { position:absolute; inset:0; overflow:auto; overscroll-behavior:contain; }
.proof-scroll:focus-visible { outline:2px solid #774a98; outline-offset:-3px; }
.proof-sheet { display:grid; place-items:center; width:100%; height:100%; }
.proof-scroll.enlarged .proof-sheet { width:200%; height:200%; }
.proof-sheet canvas { display:block; width:100%; height:100%; object-fit:contain; min-width:0; min-height:0; }
.chart-view { padding:5%; background-color:#f0ebf5; background-image:linear-gradient(#7e6a9514 1px,transparent 1px),linear-gradient(90deg,#7e6a9514 1px,transparent 1px); background-size:12px 12px; }
.chart-view canvas { image-rendering:pixelated; }
.proof-counts { display:flex; align-items:center; flex-wrap:wrap; gap:4px 10px; margin-top:8px; color:#554c57; font:12px/1.6 Consolas,"Microsoft YaHei",monospace; }
.proof-counts strong { color:#28232c; }
.proof-counts span { padding-inline-start:10px; border-inline-start:1px solid #d5ceda; }
.proof-colors { display:flex; flex-wrap:wrap; gap:4px; margin-top:8px; max-height:108px; overflow:auto; padding:2px; }
.proof-colors button { display:inline-flex; gap:4px; padding:4px 6px; min-height:27px; background:#fffefa; border:1px solid #d5ceda; font:11px/1 Consolas,"Microsoft YaHei",monospace; }
.proof-colors button i { width:12px; height:12px; border:1px solid #0003; border-radius:50%; }
.proof-colors button[aria-pressed=true] { border-color:#3d3247; box-shadow:inset 0 0 0 1px #3d3247; }
.proof-highlight { margin:4px 0 0; font-size:12px; }
@media (pointer:coarse) {
  .proof-tabs button,.proof-zoom { min-height:36px; }
  .proof-zoom { width:36px; }
  .proof-colors button { min-height:32px; }
}
</style>
