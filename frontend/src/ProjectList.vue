<script setup lang="ts">
import { computed, ref, onMounted } from "vue";
import { ArrowLeft, Copy, FolderOpen, FolderPlus, Search, Trash2, RotateCcw, Pencil, FileImage } from "@lucide/vue";
import BeadArtwork from "./BeadArtwork.vue";
import {
  type ProjectStorage,
  type SavedProject,
} from "./storage";
const props = defineProps<{
  storage: ProjectStorage;
  current: string;
  beforeAction: (id: string, name?: string) => Promise<void>;
}>();
const { listProjects, loadProject, saveProject } = props.storage;
const emit = defineEmits<{
  open: [row: SavedProject];
  create: [];
  close: [];
  rename: [id: string, name: string];
}>();
const rows = ref<SavedProject[]>([]),
  error = ref("");
const query = ref(""), trash = ref(false), loading = ref(true);
const editing = ref(""), newName = ref("");
const filtered = computed(() => rows.value.filter(row => !!row.deleted === trash.value && row.name.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())));
async function refresh() {
  rows.value = await listProjects();
}
onMounted(() => refresh().catch((e) => (error.value = e.message)).finally(() => loading.value = false));
async function open(row: SavedProject) {
  if (busy.value) return;
  error.value = "";
  busy.value = true;
  try {
    emit("open", await loadProject(row.id));
  } catch {
    error.value = "项目损坏，请打开备份";
  } finally {
    busy.value = false;
  }
}
const busy = ref(false);
async function change(row: SavedProject, action: string) {
  if (busy.value) return;
  error.value = "";
  busy.value = true;
  try {
    await props.beforeAction(
      row.id,
      action === "rename"
        ? newName.value.trim().slice(0, 80) || "未命名"
        : undefined,
    );
    if (action === "rename" && row.id === props.current) {
      emit("rename", row.id, newName.value.trim().slice(0, 80) || "未命名");
      editing.value = "";
      await refresh();
      return;
    }
    const full = await loadProject(row.id);
    if (action === "copy") {
      full.id = crypto.randomUUID();
      full.revision = 0;
      delete full.cloud;
      full.name += " 副本";
      full.createdAt = Date.now();
    } else if (action === "delete") full.deleted = Date.now();
    else if (action === "restore") delete full.deleted;
    else full.name = newName.value.trim().slice(0, 80) || "未命名";
    full.updatedAt = Date.now();
    await saveProject(full);
    if (action === "rename") { emit("rename", full.id, full.name); editing.value = ""; }
    await refresh();
  } catch {
    error.value = "保存失败，请备份项目";
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section class="project-directory">
    <button class="back-link" @click="$emit('close')"><ArrowLeft :size="14"/> 返回工作区</button>
    <div class="page-title"><div><h1>项目档案<span class="title-dot">.</span></h1><p>在此浏览、复制与恢复本机保存的拼豆项目。</p></div>
      <button class="primary" :disabled="busy" @click="$emit('create')"><FolderPlus :size="16"/> 新建项目</button></div>
    <div class="directory-controls"><div class="directory-tabs">
      <button :class="{active:!trash}" :aria-pressed="!trash" @click="trash=false">全部项目 {{ rows.filter(r => !r.deleted).length }}</button>
      <button :class="{active:trash}" :aria-pressed="trash" @click="trash=true">回收站 {{ rows.filter(r => r.deleted).length }}</button>
    </div><label class="directory-search"><Search :size="15"/><input v-model="query" type="search" placeholder="搜索项目名称" aria-label="搜索项目名称"/></label></div>
    <p class="error" v-if="error" role="alert">{{ error }}</p>
    <p v-if="loading" role="status">正在读取项目…</p>
    <div v-else-if="!filtered.length" class="directory-empty"><FolderOpen :size="32"/><h2>{{ query ? "没有匹配的项目" : trash ? "回收站为空" : "还没有项目" }}</h2><p>{{ query ? "试试其他项目名称。" : trash ? "移入回收站的项目可以在这里恢复。" : "从图片或模板开始，作品会自动出现在这里。" }}</p></div>
    <div v-else class="archive-grid" :inert="busy">
      <article v-for="r in filtered" :key="r.id" class="archive-card">
        <component :is="r.deleted ? 'div' : 'button'" class="archive-thumb" :aria-label="r.deleted ? undefined : '编辑 '+r.name" @click="!r.deleted && open(r)">
          <BeadArtwork v-if="r.project?.pattern" :title="r.name" :pattern="r.project.pattern" :max-edge="300"/>
          <img v-else-if="r.thumbnail" :src="r.thumbnail" alt="" loading="lazy"/><FileImage v-else :size="34"/>
          <span v-if="r.id===current">当前项目</span>
          <small v-if="r.project?.pattern">{{ r.project.pattern.width }} × {{ r.project.pattern.height }}</small>
        </component>
        <form v-if="editing===r.id" @submit.prevent="change(r,'rename')"><input v-model="newName" aria-label="项目名称" maxlength="80" required/><button>保存</button><button type="button" @click="editing=''">取消</button></form>
        <div v-else class="archive-name"><h3>{{ r.name }}</h3><button v-if="!r.deleted" :aria-label="'重命名 '+r.name" @click="editing=r.id; newName=r.name"><Pencil :size="14"/></button></div>
        <p>{{ new Date(r.updatedAt).toLocaleString("zh-CN", {year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}) }}</p>
        <div class="archive-actions" v-if="!r.deleted"><button @click="open(r)"><FolderOpen :size="15"/> 打开</button><button @click="change(r,'copy')"><Copy :size="14"/> 复制</button>
        <button :aria-label="'移入回收站 '+r.name" title="移入回收站" :disabled="r.id===current" @click="change(r,'delete')"><Trash2 :size="14"/></button></div>
        <button v-else @click="change(r,'restore')"><RotateCcw :size="15"/> 恢复项目</button>
      </article>
    </div>
  </section>
</template>
