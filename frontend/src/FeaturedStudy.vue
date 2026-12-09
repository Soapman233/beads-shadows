<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { ArrowUpRight, Grid2X2, Image } from "@lucide/vue";
import BeadArtwork from "./BeadArtwork.vue";
import { stats } from "./engine";
import type { StudioTemplate } from "./studioTemplates";

const props = defineProps<{ item: StudioTemplate; busy: boolean }>();
defineEmits<{ open: [] }>();
const gridView = ref(false), photoFailed = ref(false), selected = ref("");
const transitionId = ref(0), revealing = ref(false);
const board = ref<HTMLCanvasElement>();
const inventory = computed(() => stats(props.item.pattern.cells));
const photo = new URL("./assets/koi-study.webp", import.meta.url).href;
const swatches = computed(() => [...props.item.pattern.palette].sort((a,b) =>
  inventory.value.counts[b.code] - inventory.value.counts[a.code]));
watchEffect(() => {
  const canvas = board.value;
  if (!canvas || !gridView.value) return;
  const {width,height,cells,palette} = props.item.pattern;
  const size = 12, ctx = canvas.getContext("2d");
  if (!ctx) return;
  canvas.width = width * size;
  canvas.height = height * size;
  const ink = new Map(palette.map(c => [c.code,c.hex]));
  for (let i=0; i<cells.length; i++) {
    const code = cells[i];
    if (!code) continue;
    ctx.fillStyle = ink.get(code)!;
    ctx.globalAlpha = !selected.value || selected.value === code ? 1 : .15;
    const x = i%width * size, y = Math.floor(i/width)*size;
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = selected.value === code ? "#615468" : "rgba(38,32,41,.27)";
    ctx.lineWidth = selected.value === code ? 1.3 : .85;
    ctx.strokeRect(x+.45, y+.45, size-.9, size-.9);
  }
  ctx.globalAlpha = 1;
});
function setView(grid: boolean) {
  if (gridView.value === grid) return;
  transitionId.value++;
  revealing.value = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  gridView.value = grid;
  if (!grid) selected.value = "";
}
</script>
<template>
  <figure class="cover-study">
    <div class="study-stage" :class="{'is-chart':gridView}">
      <div class="study-photo" :class="{concealed:gridView}" :aria-hidden="gridView">
        <img v-if="!photoFailed" :src="photo" fetchpriority="high" width="1200" height="800" alt="淡紫色工作台上的锦鲤拼豆成品效果图" @error="photoFailed=true"/>
        <BeadArtwork v-else :pattern="item.pattern" :title="item.title"/>
      </div>
      <div v-if="gridView" class="study-blueprint">
        <div class="chart-frame"><canvas ref="board" role="img" :aria-label="item.title + '的逐格色号图纸'"></canvas></div>
        <div class="study-palette" role="group" aria-label="高亮图纸色号">
          <button v-for="color in swatches" :key="color.code" :style="{'--swatch':color.hex}" :title="color.code+' · '+inventory.counts[color.code]+' 颗'"
            :aria-label="'高亮 '+color.code" :aria-pressed="selected===color.code" @click="selected=selected===color.code ? '' : color.code"><i></i><span>{{ color.code }}</span></button>
        </div>
      </div>
      <div v-if="revealing" :key="transitionId" class="study-shutter" aria-hidden="true" @animationend.self="revealing=false">
        <i v-for="n in 40" :key="n" :style="{'--delay': ((n-1)%8*11+Math.floor((n-1)/8)*7)+'ms'}"/>
      </div>
      <div class="study-views" role="group" aria-label="作品预览">
        <button :aria-pressed="!gridView" @click="setView(false)"><Image :size="14"/>成品效果</button>
        <button :aria-pressed="gridView" @click="setView(true)"><Grid2X2 :size="14"/>色号图纸</button>
      </div>
    </div>
    <figcaption class="study-caption">
      <div class="study-identity"><p>精选图纸</p><h2>{{ item.title }}</h2></div>
      <div class="study-detail">
        <p>{{ item.pattern.width }} × {{ item.pattern.height }} 格</p>
        <span v-if="selected" role="status">{{ selected }} · {{ inventory.counts[selected] }} 颗</span>
        <span v-else>{{ inventory.total.toLocaleString("zh-CN") }} 颗 · {{ swatches.length }} 色</span>
      </div>
      <button class="study-open" :disabled="busy" aria-label="编辑锦鲤模板" @click="$emit('open')">使用模板 <ArrowUpRight :size="16"/></button>
    </figcaption>
  </figure>
</template>
