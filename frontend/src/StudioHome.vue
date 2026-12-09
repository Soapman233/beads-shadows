<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { ArrowDown, ArrowUpRight, FolderOpen, ImagePlus, Upload, CornerDownLeft } from "@lucide/vue";
import BeadArtwork from "./BeadArtwork.vue";
import FeaturedStudy from "./FeaturedStudy.vue";
import { featured, starters, koiTemplate, type StudioTemplate } from "./studioTemplates";
import { stats } from "./engine";
import "./studio-home.css";

const props = defineProps<{ busy: boolean; resume?: string }>();
const emit = defineEmits<{ sample: [item: StudioTemplate]; upload: [file: File]; directory: []; resume: []; project: [] }>();
const fileInput = ref<HTMLInputElement>(), shelfHeading = ref<HTMLElement>();
const dragDepth = ref(0), filter = ref("全部");
const groups = ["全部", "风景", "植物", "动物"];
const subjects: Record<string, { family: string; background: string }> = {
  风景徽章: { family:"风景", background:"#f2c8a8" },
  果实: { family:"植物", background:"#e2eac6" },
  花卉: { family:"植物", background:"#f2d7d7" },
  海洋: { family:"动物", background:"#cbdfea" },
};
const works = [featured, ...starters].map(item => ({
  item, total: stats(item.pattern.cells).total,
  ...(subjects[item.category] ?? { family: item.category, background: item.backdrop }),
}));
const visibleWorks = computed(() => works.filter(work => filter.value === "全部" || work.family === filter.value));
function takeFile(file?: File) {
  if (!props.busy && file) emit("upload", file);
  if (fileInput.value) fileInput.value.value = "";
}
function enterDrag(e: DragEvent) {
  if (e.dataTransfer?.types.includes("Files")) dragDepth.value++;
}
function drop(e: DragEvent) {
  dragDepth.value = 0;
  takeFile(e.dataTransfer?.files[0]);
}
async function browse() {
  filter.value = "全部";
  await nextTick();
  shelfHeading.value?.focus({ preventScroll:true });
  shelfHeading.value?.scrollIntoView({ block:"start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
}
</script>
<template>
  <div class="studio-home cover" @dragenter.prevent="enterDrag" @dragleave.prevent="dragDepth = Math.max(0, dragDepth-1)"
    @dragover.prevent @drop.prevent="drop">
    <section class="cover-hero" aria-labelledby="cover-title">
      <div class="cover-copy">
        <p class="cover-kicker"><span class="cover-signal" aria-hidden="true"></span>拼豆图纸设计工具</p>
        <h1 id="cover-title" class="cover-title"><span><b>把灵感，</b></span><span><b>拼成作品<i aria-hidden="true"></i></b></span></h1>
        <p class="cover-description">把喜欢的图片转成带色号的拼豆图纸。<br/>挑颜色、改细节，再亲手拼出来。</p>
        <div class="cover-actions">
          <button class="cover-primary" :disabled="busy" @click="fileInput?.click()"><ImagePlus :size="18"/> 上传图片</button>
          <button class="cover-secondary" @click="browse">浏览模板 <ArrowDown :size="16"/></button>
        </div>
        <input ref="fileInput" class="visually-hidden" tabindex="-1" type="file" accept="image/png,image/jpeg" aria-label="导入图片"
          @change="takeFile(($event.target as HTMLInputElement).files?.[0])"/>
        <p class="cover-filehint">也可直接拖入 JPG、PNG 图片，最大 20 MB</p>
        <div class="cover-restore">
          <button v-if="resume" class="cover-text-link" :disabled="busy" @click="emit('resume')"><CornerDownLeft :size="15"/> 继续编辑「{{ resume }}」</button>
          <button v-else class="cover-text-link" :disabled="busy" @click="emit('directory')"><FolderOpen :size="15"/> 我的项目</button>
          <span aria-hidden="true"></span>
          <button class="cover-text-link" :disabled="busy" @click="emit('project')">导入项目文件 <ArrowUpRight :size="13"/></button>
        </div>
      </div>
      <FeaturedStudy :item="koiTemplate" :busy="busy" @open="emit('sample', koiTemplate)"/>
    </section>
    <section class="cover-collection" aria-labelledby="shelf-title">
      <div class="collection-heading">
        <div><h2 id="shelf-title" ref="shelfHeading" tabindex="-1">模板作品集</h2><span class="collection-count">{{ visibleWorks.length }}</span></div>
        <div class="collection-filters" role="group" aria-label="按题材筛选">
          <button v-for="group in groups" :key="group" :aria-pressed="filter === group" @click="filter=group">{{ group }}</button>
        </div>
      </div>
      <div class="collection-grid">
        <button v-for="work in visibleWorks" :key="work.item.title" class="collection-card" :aria-label="'打开模板 · ' + work.item.title"
          :disabled="busy" @click="emit('sample',work.item)">
          <div class="collection-art" :style="{backgroundColor:work.background}">
            <BeadArtwork :pattern="work.item.pattern" :title="work.item.title"/>
            <span class="collection-open" aria-hidden="true"><ArrowUpRight :size="17"/></span>
          </div>
          <div class="collection-caption">
            <div><h3>{{ work.item.title }}</h3><p>{{ work.item.pattern.width }} × {{ work.item.pattern.height }} 格 <span>·</span> {{ work.total }} 颗</p></div>
            <div class="collection-swatches" aria-hidden="true"><i v-for="c in work.item.pattern.palette.slice(0,4)" :key="c.code" :style="{backgroundColor:c.hex}"/></div>
          </div>
        </button>
      </div>
      <span class="visually-hidden" role="status">{{ filter }}，共 {{ visibleWorks.length }} 份模板</span>
    </section>
    <div v-if="dragDepth" class="cover-drop" aria-hidden="true"><Upload :size="28"/><strong>松开以导入图片</strong></div>
  </div>
</template>
