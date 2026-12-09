<script setup lang="ts">
import { GRID_WIDTHS, COLOR_LIMITS, BOARDS, type BoardId } from "./config";
import {
  ref,
  shallowRef,
  computed,
  nextTick,
  onMounted,
  watch,
  onBeforeUnmount,
} from "vue";
import {
  stats,
  canvasPoint,
  foregroundCrop,
  isCurrent,
  rareColors,
  planMerge,
  COLOR_ALGORITHM,
  REFINED_ALGORITHM,
  STANDARD_CANDIDATES,
  type Pattern,
} from "./engine";
import { type Project, parseProject } from "./project";
import {
  type ProjectStorage,
  ProjectConflictError,
  type SavedProject,
} from "./storage";
import StudioHome from "./StudioHome.vue";
import MakingGuide from "./MakingGuide.vue";
import type { StudioTemplate } from "./studioTemplates";
import { ArrowLeft, ArrowRight, FolderOpen, CheckCircle2, Hand, Download } from "@lucide/vue";
import GridEditor from "./GridEditor.vue";
import ProjectList from "./ProjectList.vue";
import { useGeneration, isGenerationCancelled } from "./useGeneration";
import { materialsCSV } from "./materials";
import PrintView from "./PrintView.vue";
import { validateConstraints, CONSTRAINED_ALGORITHM } from "./constraints";
import { paint } from "./canvasRenderer";
import ColorReplace from "./ColorReplace.vue";
import RegionPicker from "./RegionPicker.vue";
import PalettePanel from "./PalettePanel.vue";
import PixelArtImport from "./PixelArtImport.vue";
import LiveBeadPreview from "./LiveBeadPreview.vue";
import PreviewMaterials from "./PreviewMaterials.vue";
import { DATABASE_PALETTES, PALETTES, DEFAULT_PALETTE_ID, getPalette, isDatabasePalette, loadDatabasePalette } from "./palettes/catalog";
import { BUILD_INFO } from "./buildInfo";
import { platformApi, type AccountSession } from "./platformApi";
const props = defineProps<{ storage: ProjectStorage; session: AccountSession; disconnected: boolean; visible: boolean }>();
const { getActiveProject, setActiveProject, saveProject, loadProject, listProjects, migrateDraft } = props.storage;
const home = ref(true), making = ref(false);
const projectFile = ref<HTMLInputElement>();
function showHome() {
  if (transitioning.value || initializing.value || uploading.value || processing.value || generating.value) return;
  home.value = true;
  making.value = false;
  showProjects.value = false;
}
function resumeEditor() {
  home.value = false;
  void nextTick(drawAll);
}
const cloud = ref<SavedProject["cloud"]>();
function preferredPalette() {
  const id = props.session.user?.preferredPalette;
  return id && getPalette(id)?.available ? id : DEFAULT_PALETTE_ID;
}
const paletteId = ref(preferredPalette());
const activePalette = computed(() => getPalette(paletteId.value));
const paletteOptions = computed(() => [...DATABASE_PALETTES.values(), ...PALETTES]);
const personalStock = ref(false);
async function getStockCodes(signal?: AbortSignal) {
  if (!activePalette.value?.available) throw Error("所选色卡不可用，请先选择内置色卡或联网获取此版本");
  if (!personalStock.value || !isDatabasePalette(paletteId.value)) return undefined;
  if (props.disconnected) throw Error("库存需要联网核对，可取消「仅用已有色号」后生成");
  const result = await api("/inventory/available-colors/" + paletteId.value.slice(3), { signal }) as { colors: { code: string }[] };
  return result.colors.map(color => color.code);
}
const saveConflict = ref(false);
const storedRevisions = new Map<string, number>();
const versionMessage = ref("");
const initializing = ref(true);
const gridSelection = ref<import("./engine").GridSelection | null>(null);
const requiredDraft = ref<string[]>([]),
  constraintError = ref("");
const required = ref<string[]>([]),
  roi = ref<[number, number, number, number]>();
const roiDraft = ref([0.25, 0.2, 0.75, 0.55]);
const roiDraftChanged = ref(false);
function resetConstraints(c?: Project["constraints"]) {
  required.value = [...(c?.required ?? [])];
  requiredDraft.value = [...required.value];
  roi.value = c?.roi ? [...c.roi] : undefined;
  roiDraft.value = c?.roi ? [...c.roi] : [0.25, 0.2, 0.75, 0.55];
  roiDraftChanged.value = false;
  constraintError.value = "";
}
const constraintsPending = computed(() => {
  const a = [...requiredDraft.value].sort(), b = [...required.value].sort();
  return a.length !== b.length || a.some((v,i) => v !== b[i]) || roiDraftChanged.value;
});
const transitioning = ref(false);
const normalization = ref<string>();
const projectId = ref<string>(crypto.randomUUID()),
  projectName = ref("未命名"),
  createdAt = ref(Date.now()),
  showProjects = ref(false);
const exportSnapshot = ref<Pattern>(),
  exportName = ref("");
function openPrint() {
  if (pattern.value) {
    exportSnapshot.value = clone(pattern.value);
    exportName.value = projectName.value;
    printing.value = true;
  }
}
const generation = useGeneration(),
  generating = generation.busy;
const previewGeneration = useGeneration();
const previewPattern = shallowRef<Pattern>();
const previewPanel = ref<HTMLElement>();
const previewReady = ref(false), previewError = ref(""), previewRetry = ref(0);
const previewPreset = ref(1);
const printing = ref(false),
  blockSize = ref(29),
  extra = ref(0);
const sourceCanvas = ref<HTMLCanvasElement>(),
  subjectCanvas = ref<HTMLCanvasElement>();
const image = ref<HTMLImageElement>(),
  sourceUrl = ref<string>(),
  maskUrl = ref<string>(),
  mask = ref<Uint8Array>(),
  imageId = ref(""),
  revision = ref(0),
  box = ref<number[]>(),
  points = ref<{ x: number; y: number; label: number }[]>([]);
const maskPast = ref<Uint8Array[]>([]);
const maskStroke = ref(false);
let maskPointer: number | undefined;
const maskRadius = ref(12);
let maskLast: { x: number; y: number } | undefined;
const showSelection = ref(true),
  advancedWidth = ref(64),
  advancedColors = ref(16);
const selectedBoard = ref<BoardId | "">("");
const previewRecipe = computed(() => selectedBoard.value
  ? { n: selectedBoard.value, k: advancedColors.value }
  : STANDARD_CANDIDATES[previewPreset.value]);
const tuning = computed(() => ({
  width: advancedWidth.value,
  colors: advancedColors.value,
  ...(selectedBoard.value ? { board: selectedBoard.value } : {}),
}));
const step = ref(1),
  selectionMode = ref("object"),
  tool = ref("box"),
  selectionDirty = ref(false),
  uploading = ref(false),
  processing = ref(false),
  error = ref(""),
  status = ref("导入图片"),
  saveStatus = ref("尚无草稿"),
  pitch = ref(2.6);
const health = ref({ mode: "连接中", device: "", detail: "" }),
  mode = ref(""),
  timings = ref<Record<string, number>>({});
const candidates = ref<{ label: string; pattern: Pattern; board?: BoardId }[]>([]),
  pattern = ref<Pattern>(),
  locked = ref<string[]>([]),
  chosen = ref<string | null>(null),
  dirty = ref(false);
const past = ref<string[]>([]),
  future = ref<string[]>([]),
  merge = ref<ReturnType<typeof planMerge>>();
const count = computed(() => stats(pattern.value?.cells ?? [])),
  rare = computed(() => (pattern.value ? rareColors(pattern.value) : []));
let start: { x: number; y: number } | null = null,
  timer: ReturnType<typeof setTimeout> | undefined,
  saveTimer: ReturnType<typeof setTimeout> | undefined,
  restoring = false,
  saveSerial = Promise.resolve();
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
async function api(path: string, options?: RequestInit) {
  return platformApi<any>(path, options, props.session);
}
const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () =>
      i.width > 1536 || i.height > 1536
        ? reject(Error("图像尺寸超过1536限制"))
        : resolve(i);
    i.onerror = () => reject(Error("无法解码图像"));
    i.src = url;
  });
function rgba() {
  const im = image.value!;
  const c = document.createElement("canvas");
  c.width = im.width;
  c.height = im.height;
  c.getContext("2d")!.drawImage(im, 0, 0);
  return c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
}
function encodeMask(m: Uint8Array, w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!,
    d = x.createImageData(w, h);
  for (let i = 0; i < m.length; i++)
    d.data.set([m[i] ? 255 : 0, m[i] ? 255 : 0, m[i] ? 255 : 0, 255], i * 4);
  x.putImageData(d, 0, 0);
  return c.toDataURL();
}
async function decodeMask(url: string, im: HTMLImageElement) {
  const m = await loadImage(url);
  if (m.width !== im.width || m.height !== im.height)
    throw Error("掩码与源图尺寸不符");
  const c = document.createElement("canvas");
  c.width = m.width;
  c.height = m.height;
  c.getContext("2d")!.drawImage(m, 0, 0);
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  return Uint8Array.from({ length: c.width * c.height }, (_, i) =>
    d[i * 4] > 127 ? 1 : 0,
  );
}
function project(): Project {
  return clone({
    schemaVersion: 2,
    paletteId: paletteId.value,
    constraints: { required: required.value, roi: roi.value, weight: 3 },
    normalization: normalization.value,
    pattern: pattern.value,
    source: sourceUrl.value,
    mask: maskUrl.value,
    box: box.value,
    points: points.value,
    locked: locked.value,
    step: step.value,
    pitch: pitch.value,
    selectionMode: selectionMode.value,
    selectionDirty: selectionDirty.value,
    tuning: tuning.value,
  });
}
let saveVersion = 0;
function thumbnail(im = image.value) {
  if (!im) return undefined;
  const c = document.createElement("canvas");
  c.width = 80;
  c.height = 80;
  const scale = Math.min(80 / im.width, 80 / im.height),
    w = im.width * scale,
    h = im.height * scale;
  c.getContext("2d")!.drawImage(im, (80 - w) / 2, (80 - h) / 2, w, h);
  return c.toDataURL();
}
function queueSave() {
  if (saveConflict.value) return Promise.reject(new ProjectConflictError());
  const value = project(),
    id = projectId.value,
    name = projectName.value,
    created = createdAt.value,
    version = saveVersion,
    thumb = thumbnail(),
    cloudLink = cloud.value ? { ...cloud.value } : undefined;
  const task = saveSerial
    .catch(() => {})
    .then(async () => {
      const savedRevision = await saveProject({
        id,
        name,
        createdAt: created,
        updatedAt: Date.now(),
        thumbnail: thumb,
        project: value,
        cloud: cloudLink,
      }, storedRevisions.get(id) ?? 0);
      storedRevisions.set(id, savedRevision);
    });
  saveSerial = task;
  void task.then(
    () => {
      if (id === projectId.value && version === saveVersion) {
        saveStatus.value = "已自动保存";
        setActiveProject(id);
      }
    },
    (e) => {
      if (id === projectId.value) {
        if (e instanceof ProjectConflictError) saveConflict.value = true;
        if (version === saveVersion) saveStatus.value = e instanceof ProjectConflictError ? e.message : "保存失败，请下载项目备份";
      }
    },
  );
  return task;
}
function autosave(markPending = true) {
  if (restoring || saveConflict.value || (!sourceUrl.value && !pattern.value)) return;
  if (markPending && cloud.value && !cloud.value.pending) cloud.value = { ...cloud.value, pending: true };
  clearTimeout(saveTimer);
  saveVersion++;
  saveStatus.value = "等待保存…";
  saveTimer = setTimeout(() => {
    void queueSave().catch(() => {});
  }, 450);
}
function beforeLeave(e: BeforeUnloadEvent) {
  if (saveConflict.value || saveStatus.value.includes("等待") || saveStatus.value.includes("失败")) {
    e.preventDefault();
    e.returnValue = "";
  }
}
window.addEventListener("beforeunload", beforeLeave);
onBeforeUnmount(() => window.removeEventListener("beforeunload", beforeLeave));
onBeforeUnmount(() => {
  clearTimeout(saveTimer);
  clearTimeout(timer);
  revision.value++;
});
watch(
  [advancedWidth, selectedBoard, advancedColors, required, roi, paletteId, personalStock],
  () => {
    generation.cancel();
    revision.value++;
    candidates.value = [];
    drawSource();
  },
  { deep: true },
);
watch(
  [
    projectName,
    sourceUrl,
    maskUrl,
    pattern,
    points,
    box,
    locked,
    step,
    pitch,
    selectionMode,
    selectionDirty,
    advancedWidth,
    selectedBoard,
    advancedColors,
    required,
    roi,
    paletteId,
  ],
  () => autosave(),
  { deep: true },
);
async function restore(p: Project, row?: SavedProject) {
  maskStroke.value = false;
  start = null;
  tool.value = "box";
  generation.cancel();
  const token = ++revision.value;
  const im = p.source ? await loadImage(p.source) : undefined,
    m = p.mask && im ? await decodeMask(p.mask, im) : undefined;
  if (
    im &&
    (p.points.some((q) => q.x >= im.width || q.y >= im.height) ||
      (p.box && (p.box[2] > im.width || p.box[3] > im.height)))
  )
    throw Error("提示坐标超出图片范围");
  if (token !== revision.value) return;
  clearTimeout(timer);
  clearTimeout(saveTimer);
  saveVersion++;
  restoring = true;
  saveConflict.value = false;
  paletteId.value = p.paletteId ?? p.pattern?.paletteId ?? "legacy-mard220";
  if (isDatabasePalette(paletteId.value) && !activePalette.value)
    void loadDatabasePalette(paletteId.value.slice(3)).catch(() => {});
  gridSelection.value = null;
  resetConstraints(p.constraints);
  normalization.value = p.normalization;
  if (row) {
    setActiveProject(row.id);
    projectId.value = row.id;
    projectName.value = row.name;
    createdAt.value = row.createdAt;
    storedRevisions.set(row.id, row.revision ?? 0);
    cloud.value = row.cloud;
  }
  sourceUrl.value = p.source;
  image.value = im;
  mask.value = m;
  maskUrl.value = p.mask;
  imageId.value = "";
  box.value = p.box;
  points.value = p.points;
  pattern.value = p.pattern;
  locked.value = p.locked;
  step.value = p.step;
  home.value = false;
  making.value = false;
  pitch.value = p.pitch;
  advancedWidth.value = p.tuning?.width ?? 64;
  selectedBoard.value = p.tuning?.board ?? "";
  advancedColors.value = p.tuning?.colors ?? 16;
  selectionMode.value = p.selectionMode;
  selectionDirty.value = p.selectionDirty;
  past.value = [];
  future.value = [];
  maskPast.value = [];
  candidates.value = [];
  merge.value = undefined;
  chosen.value = p.pattern?.palette[0]?.code ?? null;
  dirty.value = false;
  await nextTick();
  restoring = false;
  drawAll();
  status.value = im ? "项目已恢复" : "已打开图纸（无原图）";
  if (row) saveStatus.value = "已自动保存";
  else autosave();
}
onMounted(() => {
  const entryView = window.history.state?.beadLocalView;
  void checkVersion()
    .catch(
      () =>
        (health.value = {
          mode: "服务未连接",
          device: "",
          detail: "已保存图纸仍可编辑；提取主体需要本地服务",
        }),
    );
  void (async () => {
    try {
      await migrateDraft();
      const rows = await listProjects(),
        row =
          rows.find((r) => r.id === getActiveProject() && !r.deleted) ??
          rows.find((r) => !r.deleted);
      if (row && revision.value === 0) {
        const full = await loadProject(row.id);
        if (revision.value === 0) {
          await restore(full.project, full);
          // Fresh visits open the cover. Reloading an editing tab resumes its chart.
          home.value = entryView !== "edit";
        }
      }
      if (entryView === "directory") showProjects.value = true;
    } catch {
      saveStatus.value = "草稿恢复失败，可打开已导出的项目";
    } finally {
      initializing.value = false;
    }
  })();
});
async function checkVersion() {
  const v = await api("/health");
  health.value = v;
  versionMessage.value = v.appId !== "beads-shadows"
    ? "后端版本未识别，请用本工程启动脚本重启服务。"
    : BUILD_INFO.buildId !== "development" && v.frontendBuild?.buildId !== BUILD_INFO.buildId
      ? "有新版本可用，请保存后刷新。" : "";
}
function checkOnFocus() { void checkVersion().catch(() => {}); }
window.addEventListener("focus", checkOnFocus);
onBeforeUnmount(() => window.removeEventListener("focus", checkOnFocus));
async function refreshVersion() {
  try { settleTasks(); await flushProject(); window.location.reload(); }
  catch (e) { error.value = (e as Error).message; }
}
watch(paletteId, () => { personalStock.value = false; if (!restoring) { resetConstraints(); if (step.value === 2) step.value = 1; } });
function useBuiltInPalette() {
  paletteId.value = DEFAULT_PALETTE_ID;
  error.value = "";
}
const replacement = ref(false);
let resolveReplacement: ((v: boolean) => void) | undefined;
function allowReplace(): Promise<boolean> {
  resolveReplacement?.(false);
  resolveReplacement = undefined;
  if (!dirty.value) return Promise.resolve(true);
  replacement.value = true;
  return new Promise((r) => (resolveReplacement = r));
}
function confirmReplace(v: boolean) {
  replacement.value = false;
  resolveReplacement?.(v);
  resolveReplacement = undefined;
}
async function upload(e: Event) {
  const target = e.target as HTMLInputElement;
  const file = target.files?.[0];
  target.value = "";
  if (file) await importImage(file);
}
async function importImage(f: File) {
  if (uploading.value || transitioning.value) return;
  if (!(await allowReplace())) return;
  if (f.size > 20 * 1024 * 1024) {
    error.value = "图片请小于20MB";
    return;
  }
  generation.cancel();
  const rev = ++revision.value;
  uploading.value = true;
  clearTimeout(timer);
  try {
    const form = new FormData();
    form.append("file", f);
    const v = await api("/images", { method: "POST", body: form }),
      im = await loadImage(v.image);
    if (rev !== revision.value) return;
    maskPast.value = [];
    maskStroke.value = false;
    start = null;
    tool.value = "box";
    sourceUrl.value = v.image;
    resetConstraints();
    normalization.value = v.normalization?.version;
    image.value = im;
    imageId.value = v.imageId;
    mask.value = undefined;
    maskUrl.value = undefined;
    box.value = undefined;
    points.value = [];
    pattern.value = undefined;
    candidates.value = [];
    past.value = [];
    future.value = [];
    locked.value = [];
    merge.value = undefined;
    dirty.value = false;
    step.value = 1;
    selectionDirty.value = false;
    error.value = "";
    selectionMode.value = "object";
    status.value = rgba().some((v, i) => i % 4 === 3 && v < 128)
      ? "图片包含透明区域，可选择「整张图片」直接制图。"
      : "选择整图，或框选主体";
    await nextTick();
    drawAll();
  } catch (e) {
    if (rev === revision.value) error.value = (e as Error).message;
  } finally {
    uploading.value = false;
  }
}
async function importAsNewProject(file: File, pixelArt: boolean) {
  if (transitioning.value || uploading.value || processing.value || generating.value) return false;
  transitioning.value = true;
  try {
    settleTasks();
    await flushProject();
    if (!["image/png","image/jpeg"].includes(file.type)) throw Error("请选择 JPG 或 PNG 图片");
    if (file.size > 20 * 1024 * 1024) throw Error("图片请小于 20 MB");
    const form = new FormData(); form.append('file', file);
    const result = await api('/images', { method: 'POST', body: form });
    const imported = await loadImage(result.image);
    const now = Date.now();
    const p: Project = { schemaVersion: 2, source: result.image, normalization: result.normalization?.version,
      paletteId: paletteId.value, points: [], locked: [], step: 1, pitch: pitch.value,
      selectionMode: pixelArt ? 'whole' : 'object', selectionDirty: false,
      tuning: tuning.value };
    const name = pixelArt ? projectName.value + ' · 像素画' : file.name.replace(/\.[^.]+$/, '');
    const row = { id: crypto.randomUUID(), name: name.slice(0, 80), createdAt: now, updatedAt: now, thumbnail: thumbnail(imported), project: p };
    const savedRevision = await saveProject(row, 0);
    await restore(p, { ...row, revision: savedRevision });
    imageId.value = result.imageId;
    error.value = "";
    status.value = "已导入图片。可直接生成整图，也可以在原图上框选主体。";
    if (pixelArt) whole();
    return true;
  } catch (e) { error.value = (e as Error).message; return false; }
  finally { transitioning.value = false; }
}
async function startTemplate(item: StudioTemplate) {
  if (transitioning.value || uploading.value || processing.value || generating.value) return;
  transitioning.value = true;
  try {
    settleTasks();
    await flushProject();
    const pat = clone(item.pattern);
    const source = document.createElement("canvas");
    source.width = pat.width;
    source.height = pat.height;
    const ctx = source.getContext("2d")!;
    const colors = new Map(pat.palette.map(c => [c.code, c.hex]));
    pat.cells.forEach((code, i) => {
      if (!code) return;
      ctx.fillStyle = colors.get(code)!;
      ctx.fillRect(i % pat.width, Math.floor(i / pat.width), 1, 1);
    });
    const now = Date.now();
    const p: Project = {
      schemaVersion: 2, paletteId: pat.paletteId, pattern: pat, source: source.toDataURL(),
      mask: encodeMask(Uint8Array.from(pat.cells, c => c ? 1 : 0), pat.width, pat.height),
      points: [], locked: [], step: 3, pitch: 2.6, selectionMode: "whole", selectionDirty: false,
    };
    const row = { id: crypto.randomUUID(), name: item.title, createdAt: now, updatedAt: now,
      thumbnail: p.source, project: p };
    const saved = await saveProject(row, 0);
    await restore(p, { ...row, revision: saved });
    status.value = "模板已存为独立项目";
    error.value = "";
  } catch (e) { error.value = (e as Error).message; }
  finally { transitioning.value = false; }
}
const adoptPixelArt = (file: File) => importAsNewProject(file, true);
function wholeImageMask(pixels: Uint8ClampedArray) {
  const selection = new Uint8Array(pixels.length / 4);
  for (let i = 0; i < selection.length; i++) selection[i] = pixels[i * 4 + 3] >= 128 ? 1 : 0;
  return selection;
}
const previewVisible = computed(() => props.visible && !home.value && !showProjects.value && step.value === 1);
const previewEnabled = computed(() => previewVisible.value && !initializing.value &&
  !transitioning.value && !uploading.value && !processing.value && !generating.value &&
  !selectionDirty.value && !maskStroke.value);
watch([previewEnabled, image, mask, maskUrl, paletteId, () => activePalette.value?.available,
  personalStock, () => personalStock.value && props.disconnected, previewRecipe, previewRetry],
  ([enabled, source], previous, onCleanup) => {
    previewReady.value = false;
    previewError.value = "";
    if (!previewVisible.value || source !== previous[1]) previewPattern.value = undefined;
    if (!enabled || !source) return;
    const selection = mask.value, palette = paletteId.value, { n, k } = previewRecipe.value;
    const controller = new AbortController();
    const delay = setTimeout(async () => {
      try {
        const stock = await getStockCodes(controller.signal);
        if (controller.signal.aborted) return;
        const pixels = rgba();
        const result = await previewGeneration.runPreview(pixels, selection ?? wholeImageMask(pixels),
          source.width, source.height, n, k, palette, stock);
        if (!controller.signal.aborted) {
          previewPattern.value = result;
          previewReady.value = true;
        }
      } catch (e) {
        if (!controller.signal.aborted && !isGenerationCancelled(e)) previewError.value = (e as Error).message;
      }
    }, 140);
    onCleanup(() => {
      clearTimeout(delay);
      controller.abort();
      previewGeneration.cancel();
    });
  }, { immediate: true });
async function comparePreviewPlans() {
  if (!image.value || uploading.value || processing.value || selectionDirty.value || maskStroke.value || generating.value) return;
  if (!mask.value) whole();
  await makeCandidates();
}
function useCurrentPreview(result = previewPattern.value) {
  if (result && previewEnabled.value && previewReady.value && previewPattern.value) {
    return choose(result, previewPattern.value);
  }
}
function jumpToPreview() {
  previewPanel.value?.focus({ preventScroll: true });
  previewPanel.value?.scrollIntoView({ block: "start" });
}
function whole() {
  maskPast.value = [];
  generation.cancel();
  revision.value++;
  clearTimeout(timer);
  selectionMode.value = "whole";
  const im = image.value!;
  mask.value = wholeImageMask(rgba());
  maskUrl.value = encodeMask(mask.value, im.width, im.height);
  selectionDirty.value = false;
  candidates.value = [];
  mode.value = "整图制图 · 未调用分割";
  drawAll();
  status.value = "已选择整图";
}
function objectMode() {
  generation.cancel();
  selectionMode.value = "object";
  selectionDirty.value = true;
  revision.value++;
  candidates.value = [];
  if (box.value) schedule();
  status.value = "框选主体，松手提取";
}
function drawAll() {
  drawSource();
  const c = subjectCanvas.value,
    im = image.value,
    m = mask.value;
  if (c) {
    c.width = im?.width ?? 300;
    c.height = im?.height ?? 200;
    if (im && m) {
      const x = c.getContext("2d")!;
      x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < m.length; i++) if (!m[i]) d.data[i * 4 + 3] = 0;
      x.putImageData(d, 0, 0);
    }
  }
}
function drawSource() {
  const c = sourceCanvas.value,
    im = image.value;
  if (!c || !im) return;
  c.width = im.width;
  c.height = im.height;
  const x = c.getContext("2d")!;
  x.drawImage(im, 0, 0);
  if (showSelection.value && mask.value && !selectionDirty.value) {
    const d = x.getImageData(0, 0, im.width, im.height);
    for (let i = 0; i < mask.value.length; i++)
      if (mask.value[i]) {
        d.data[i * 4] = Math.round(d.data[i * 4] * 0.62 + 43 * 0.38);
        d.data[i * 4 + 1] = Math.round(d.data[i * 4 + 1] * 0.62 + 175 * 0.38);
        d.data[i * 4 + 2] = Math.round(d.data[i * 4 + 2] * 0.62 + 128 * 0.38);
      }
    x.putImageData(d, 0, 0);
  }
  const scale = im.width / (c.getBoundingClientRect().width || im.width);
  if (box.value && selectionMode.value === "object") {
    x.strokeStyle = "#f3a443";
    x.lineWidth = 2 * scale;
    x.strokeRect(
      box.value[0],
      box.value[1],
      box.value[2] - box.value[0],
      box.value[3] - box.value[1],
    );
  }
  if (roi.value) {
    x.strokeStyle = "#9844b5";
    x.lineWidth = 2 * scale;
    x.strokeRect(
      roi.value[0] * im.width,
      roi.value[1] * im.height,
      (roi.value[2] - roi.value[0]) * im.width,
      (roi.value[3] - roi.value[1]) * im.height,
    );
  }
  for (const p of points.value) {
    x.fillStyle = p.label ? "#19b885" : "#ee6058";
    x.beginPath();
    x.arc(p.x, p.y, 5 * scale, 0, Math.PI * 2);
    x.fill();
  }
}
function pos(e: PointerEvent) {
  const im = image.value!;
  return canvasPoint(
    e.clientX,
    e.clientY,
    sourceCanvas.value!.getBoundingClientRect(),
    im.width,
    im.height,
  );
}
function changed() {
  generation.cancel();
  revision.value++;
  selectionDirty.value = true;
  candidates.value = [];
  merge.value = undefined;
  drawSource();
  schedule();
}
let maskFrame = 0;
function requestMaskDraw() {
  if (!maskFrame)
    maskFrame = requestAnimationFrame(() => {
      maskFrame = 0;
      drawAll();
    });
}
function maskPaint(e: PointerEvent) {
  const c = sourceCanvas.value!,
    rect = c.getBoundingClientRect();
  if (
    e.clientX < rect.left ||
    e.clientY < rect.top ||
    e.clientX >= rect.right ||
    e.clientY >= rect.bottom
  ) {
    maskLast = undefined;
    return;
  }
  const im = image.value!,
    p = pos(e),
    m = mask.value!,
    r = maskRadius.value,
    last = maskLast ?? p,
    steps = Math.max(
      1,
      Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / Math.max(1, r / 2)),
    );
  for (let j = 0; j <= steps; j++) {
    const px = last.x + ((p.x - last.x) * j) / steps,
      py = last.y + ((p.y - last.y) * j) / steps;
    for (
      let y = Math.max(0, Math.floor(py - r));
      y < Math.min(im.height, py + r + 1);
      y++
    )
      for (
        let x = Math.max(0, Math.floor(px - r));
        x < Math.min(im.width, px + r + 1);
        x++
      )
        if ((x - px) ** 2 + (y - py) ** 2 <= r * r)
          m[y * im.width + x] = tool.value === "mask-add" ? 1 : 0;
  }
  maskLast = p;
  requestMaskDraw();
}
function maskUndo() {
  if (!maskPast.value.length || !image.value) return;
  if (
    maskPast.value.at(-1)!.length !==
    image.value.width * image.value.height
  ) {
    maskPast.value = [];
    return;
  }
  generation.cancel();
  revision.value++;
  mask.value = maskPast.value.pop();
  maskUrl.value = encodeMask(
    mask.value!,
    image.value.width,
    image.value.height,
  );
  candidates.value = [];
  drawAll();
}
function down(e: PointerEvent) {
  if (e.button !== 0 || !e.isPrimary || transitioning.value || maskStroke.value)
    return;
  if (tool.value.startsWith("mask-") && mask.value) {
    maskPast.value.push(mask.value.slice());
    if (maskPast.value.length > 10) maskPast.value.shift();
    maskStroke.value = true;
    maskPointer = e.pointerId;
    maskLast = undefined;
    selectionDirty.value = false;
    generation.cancel();
    revision.value++;
    candidates.value = [];
    clearTimeout(timer);
    sourceCanvas.value!.setPointerCapture(e.pointerId);
    maskPaint(e);
    return;
  }
  if (!image.value || uploading.value || selectionMode.value !== "object")
    return;
  const p = pos(e);
  if (tool.value === "box") {
    start = p;
    revision.value++;
    selectionDirty.value = true;
    sourceCanvas.value!.setPointerCapture(e.pointerId);
  } else if (box.value) {
    if (points.value.length >= 200) { error.value = "修正点最多200个，请撤回部分点后继续"; return; }
    points.value.push({ ...p, label: tool.value === "keep" ? 1 : 0 });
    changed();
  }
}
function move(e: PointerEvent) {
  if (!e.isPrimary) return;
  if (!maskStroke.value && !start && tool.value.startsWith("mask-") && image.value) {
    drawSource();
    const c = sourceCanvas.value!,
      p = pos(e),
      x = c.getContext("2d")!;
    x.strokeStyle = "#d96b00";
    x.lineWidth = (2 * image.value.width) / c.getBoundingClientRect().width;
    x.beginPath();
    x.arc(p.x, p.y, maskRadius.value, 0, Math.PI * 2);
    x.stroke();
  }
  if (maskStroke.value && e.pointerId !== maskPointer) return;
  if (maskStroke.value) {
    maskPaint(e);
    return;
  }
  if (!start) return;
  const p = pos(e);
  box.value = [
    Math.min(start.x, p.x),
    Math.min(start.y, p.y),
    Math.max(start.x, p.x),
    Math.max(start.y, p.y),
  ];
  drawSource();
}
function up(e?: PointerEvent) {
  if (e && !e.isPrimary) return;
  if (maskStroke.value && e && e.pointerId !== maskPointer) return;
  if (maskStroke.value) {
    maskPointer = undefined;
    maskStroke.value = false;
    if (maskFrame) {
      cancelAnimationFrame(maskFrame);
      maskFrame = 0;
      drawAll();
    }
    maskLast = undefined;
    selectionDirty.value = false;
    maskUrl.value = encodeMask(
      mask.value!,
      image.value!.width,
      image.value!.height,
    );
    dirty.value = true;
    return;
  }
  if (!start) return;
  start = null;
  points.value = [];
  if (
    box.value &&
    (box.value[2] - box.value[0] < 3 || box.value[3] - box.value[1] < 3)
  )
    box.value = undefined;
  changed();
}
function removePoint() {
  points.value.pop();
  changed();
}
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(segment, 300);
}
async function segment() {
  if (points.value.length > 200) { error.value = "此项目超过200个修正点，请撤回部分点后重新提取"; return; }
  if (
    processing.value ||
    !box.value ||
    selectionMode.value !== "object" ||
    !image.value ||
    !sourceUrl.value ||
    start
  )
    return;
  if (props.disconnected) {
    error.value = "主体提取需要联网，可以先用整张图片生成。";
    return;
  }
  const rev = revision.value,
    src = sourceUrl.value,
    im = image.value;
  const selectedBox = box.value.map(Math.round),
    selectedPoints = points.value.map((p) => ({
      ...p,
      x: Math.round(p.x),
      y: Math.round(p.y),
    }));
  const current = () =>
    rev === revision.value &&
    src === sourceUrl.value &&
    im === image.value &&
    selectionMode.value === "object";
  processing.value = true;
  error.value = "";
  try {
    const register = async () => {
      if (!current()) return undefined;
      const blob = await (await fetch(src)).blob();
      if (!current()) return undefined;
      const f = new FormData();
      f.append("file", blob, "restored.png");
      const uploaded = await api("/images", { method: "POST", body: f });
      if (!current()) return undefined;
      imageId.value = uploaded.imageId;
      return uploaded.imageId as string;
    };
    let id = imageId.value;
    if (!id) {
      const registered = await register();
      if (!registered) return;
      id = registered;
    }
    if (!current()) return;
    const request = (requestId: string) =>
      api("/segment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageId: requestId,
          box: selectedBox,
          points: selectedPoints,
          revision: rev,
        }),
      });
    let v;
    try {
      v = await request(id);
    } catch (e) {
      if (!current()) return;
      if (![404, 410].includes((e as Error & { status?: number }).status ?? 0))
        throw e;
      imageId.value = "";
      const registered = await register();
      if (!registered) return;
      id = registered;
      // One recovery retry only; a second expiry/error reaches the outer handler.
      v = await request(id);
    }
    if (
      !current() ||
      !isCurrent(v.imageId, v.revision, imageId.value, revision.value)
    )
      return;
    const m = await decodeMask(v.mask, im);
    if (
      !current() ||
      !isCurrent(v.imageId, v.revision, imageId.value, revision.value)
    )
      return;
    maskPast.value = [];
    mask.value = m;
    maskUrl.value = v.mask;
    selectionDirty.value = false;
    mode.value = v.mode;
    timings.value = v.timings;
    status.value = "主体已提取，可补选或去除";
    drawAll();
  } catch (e) {
    if (current()) {
      error.value = e instanceof TypeError ? "无法连接主体提取服务，可恢复连接后重试。" : (e as Error).message;
      status.value = "提取失败，可重试或改用整张图片。";
      if (
        [404, 409, 410].includes((e as Error & { status?: number }).status ?? 0)
      )
        imageId.value = "";
    }
  } finally {
    processing.value = false;
    if (
      rev !== revision.value &&
      selectionMode.value === "object" &&
      selectionDirty.value
    )
      schedule();
  }
}
async function makeCandidates() {
  if (!mask.value || selectionDirty.value) return;
  const rev = revision.value;
  try {
    const t = performance.now(),
      im = image.value!;
    const codes = await getStockCodes();
    if (rev !== revision.value) return;
    const out = await generation.run(
      rgba(), mask.value, im.width, im.height, !!selectedBoard.value,
      selectedBoard.value || advancedWidth.value, advancedColors.value, undefined, paletteId.value, codes,
    );
    if (rev !== revision.value) return;
    candidates.value = out;
    timings.value = { ...timings.value, candidatesMs: performance.now() - t };
    step.value = 2;
    await nextTick();
    drawCandidates();
    error.value = "";
  } catch (e) {
    if (rev === revision.value && !isGenerationCancelled(e))
      error.value = (e as Error).message;
  }
}
function drawCandidates() {
  document
    .querySelectorAll<HTMLCanvasElement>(".candidate canvas.pattern-preview")
    .forEach((c, i) => paint(c, candidates.value[i].pattern, 6));
  document
    .querySelectorAll<HTMLCanvasElement>(".candidate canvas.original-preview")
    .forEach((c, i) => drawOriginal(c, candidates.value[i].pattern, !candidates.value[i].board));
}
function drawOriginal(c: HTMLCanvasElement, p: Pattern, padded: boolean) {
  const im = image.value,
    m = mask.value;
  if (!im || !m) return;
  const d = rgba();
  const [x0, y0, x1, y1] = foregroundCrop(d, im.width, im.height, m, padded);
  const tmp = document.createElement("canvas");
  tmp.width = im.width;
  tmp.height = im.height;
  const tx = tmp.getContext("2d")!,
    data = tx.createImageData(im.width, im.height);
  data.data.set(d);
  for (let i = 0; i < m.length; i++) if (!m[i]) data.data[i * 4 + 3] = 0;
  tx.putImageData(data, 0, 0);
  c.width = p.width * 6;
  c.height = p.height * 6;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#edf0ea";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(tmp, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
}
async function customCandidate() {
  if (!image.value || !mask.value || selectionDirty.value) return;
  const rev = revision.value;
  try {
    const im = image.value,
      t = performance.now();
    const codes = await getStockCodes();
    if (rev !== revision.value) return;
    const pixels = rgba();
    const result = await generation.run(
      pixels,
      mask.value,
      im.width,
      im.height,
      true,
      selectedBoard.value || advancedWidth.value,
      advancedColors.value,
      undefined,
      paletteId.value,
      codes,
    );
    if (rev !== revision.value) return;
    candidates.value = result;
    error.value = "";
    timings.value = { ...timings.value, customMs: performance.now() - t };
    await nextTick();
    drawCandidates();
  } catch (e) {
    if (rev === revision.value && !isGenerationCancelled(e))
      error.value = (e as Error).message;
  }
}
function applyConstraints(withROI: boolean) {
  try {
    const c = validateConstraints(
      {
        required: requiredDraft.value,
        roi: withROI ? roiDraft.value : roi.value,
        weight: 3,
      },
      advancedColors.value,
      activePalette.value?.colors,
    );
    required.value = c.required;
    roi.value = c.roi;
    if (withROI) roiDraftChanged.value = false;
    constraintError.value = "";
  } catch (e) {
    constraintError.value = (e as Error).message;
  }
}
async function detailCandidate() {
  if (!image.value || !mask.value || selectionDirty.value || processing.value || uploading.value) return;
  const rev = revision.value;
  try {
    const im = image.value;
    const codes = await getStockCodes();
    if (rev !== revision.value) return;
    const out = await generation.run(
      rgba(),
      mask.value,
      im.width,
      im.height,
      true,
      selectedBoard.value || advancedWidth.value,
      advancedColors.value,
      { required: required.value, roi: roi.value, weight: 3 },
      paletteId.value,
      codes,
    );
    if (rev !== revision.value) return;
    candidates.value = out;
    error.value = "";
    await nextTick();
    drawCandidates();
  } catch (e) {
    if (rev === revision.value && !isGenerationCancelled(e))
      error.value = (e as Error).message;
  }
}
async function choose(p: Pattern, sourcePreview?: Pattern) {
  const requestRevision = revision.value;
  if (pattern.value && !(await allowReplace())) return;
  if (requestRevision !== revision.value) return;
  if (sourcePreview) {
    if (!previewEnabled.value || !previewReady.value || previewPattern.value !== sourcePreview) return;
    if (!mask.value) whole();
  }
  gridSelection.value = null;
  pattern.value = clone(p);
  locked.value = [];
  dirty.value = false;
  past.value = [];
  future.value = [];
  merge.value = undefined;
  chosen.value = p.palette[0]?.code ?? null;
  step.value = 3;
  await nextTick();
}
function snapshot() {
  return JSON.stringify({ pattern: pattern.value, locked: locked.value });
}
function checkpoint() {
  past.value.push(snapshot());
  if (past.value.length > 20) past.value.shift();
  future.value = [];
  merge.value = undefined;
  dirty.value = true;
}
function undo(redo = false) {
  const from = redo ? future : past,
    to = redo ? past : future;
  const v = from.value.pop();
  if (!v) return;
  to.value.push(snapshot());
  const s = JSON.parse(v);
  pattern.value = s.pattern;
  locked.value = s.locked;
  if (chosen.value !== null && !pattern.value!.palette.some(c => c.code === chosen.value))
    chosen.value = pattern.value!.palette[0]?.code ?? null;
  merge.value = undefined;
  dirty.value = true;
}
function applyStroke(cells: (string | null)[]) {
  checkpoint();
  pattern.value = { ...pattern.value!, cells };
}
function lock(code: string) {
  checkpoint();
  locked.value = locked.value.includes(code)
    ? locked.value.filter((c) => c !== code)
    : [...locked.value, code];
}
async function suggest() {
  if (!pattern.value) return;
  merge.value = planMerge(pattern.value, locked.value);
  await nextTick();
  const c = document.querySelector<HTMLCanvasElement>("#merge-preview");
  if (c) paint(c, merge.value.pattern, 5);
}
function applyColorReplace(p: Pattern) {
  checkpoint();
  pattern.value = clone(p);
  chosen.value = p.palette[0]?.code ?? null;
  status.value = "已替换，可撤销";
}
function applyMerge() {
  if (!merge.value?.affected) return;
  const p = clone(merge.value.pattern);
  checkpoint();
  pattern.value = p;
  chosen.value = p.palette[0]?.code ?? null;
}
function download(blob: Blob, name: string) {
  const u = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
function fileStem() {
  return projectName.value.replace(/[<>:"/\\|?*]/g, "_").trim().replace(/[. ]+$/, "") || "豆影图纸";
}
function exportCSV() {
  if (pattern.value)
    download(
      new Blob(
        [materialsCSV(clone(pattern.value), extra.value, projectName.value)],
        {
          type: "text/csv;charset=utf-8",
        },
      ),
      fileStem() + " - 材料.csv",
    );
}
function exportPNG() {
  if (!pattern.value) return;
  const c = document.createElement("canvas");
  paint(c, clone(pattern.value), 30, true, projectName.value);
  const name = fileStem() + " - 图纸.png";
  c.toBlob(b => {
    if (b) download(b, name);
    else error.value = "导出 PNG 失败，请重试";
  });
}
function exportProject() {
  download(
    new Blob([JSON.stringify({ ...project(), statistics: count.value })], {
      type: "application/json",
    }),
    fileStem() + ".json",
  );
}
async function openProject(e: Event) {
  const input = e.target as HTMLInputElement,
    f = input.files?.[0];
  if (!f || transitioning.value) return;
  transitioning.value = true;
  try {
    if (f.size > 50_000_000) throw Error("项目文件过大");
    const p = parseProject(await f.text());
    const im = p.source ? await loadImage(p.source) : undefined;
    if (p.mask && im) await decodeMask(p.mask, im);
    if (
      im &&
      (p.points.some((q) => q.x >= im.width || q.y >= im.height) ||
        (p.box && (p.box[2] > im.width || p.box[3] > im.height)))
    )
      throw Error("提示坐标超出图片范围");
    settleTasks();
    await flushProject();
    const now = Date.now(),
      row = {
        id: crypto.randomUUID(),
        name: f.name.replace(/\.json$/i, "").slice(0, 80) || "导入项目",
        createdAt: now,
        updatedAt: now,
        project: p,
      };
    const savedRevision = await saveProject(row);
    await restore(p, { ...row, revision: savedRevision });
    error.value = "";
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    input.value = "";
    transitioning.value = false;
  }
}
function settleTasks() {
  up();
  generation.cancel();
  revision.value++;
  clearTimeout(timer);
}
async function flushProject() {
  await nextTick();
  clearTimeout(saveTimer);
  if (saveConflict.value) throw new ProjectConflictError();
  if (saveStatus.value === "已自动保存") { await saveSerial; return; }
  saveVersion++;
  if (sourceUrl.value || pattern.value) {
    saveStatus.value = "等待保存…";
    await queueSave();
  } else await saveSerial;
}
async function openDirectory() {
  if (transitioning.value || initializing.value || uploading.value || processing.value || generating.value) return;
  try {
    await flushProject();
    showProjects.value = true;
  } catch {
    error.value = "保存失败，请先下载项目备份";
  }
}
async function prepareProjectAction(id: string, name?: string) {
  if (id === projectId.value && name !== undefined) projectName.value = name;
  await flushProject();
}
async function switchProject(row: SavedProject) {
  if (transitioning.value) return;
  transitioning.value = true;
  try {
    settleTasks();
    await flushProject();
    if (row.id !== projectId.value) {
      const latest = await loadProject(row.id);
      await restore(latest.project, latest);
    }
    showProjects.value = false;
    resumeEditor();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    transitioning.value = false;
  }
}
async function newProject() {
  if (transitioning.value) return;
  transitioning.value = true;
  try {
    maskStroke.value = false;
    start = null;
    tool.value = "box";
    settleTasks();
    await flushProject();
    generation.cancel();
    revision.value++;
    clearTimeout(timer);
    sourceUrl.value = undefined;
    maskUrl.value = undefined;
    image.value = undefined;
    mask.value = undefined;
    maskPast.value = [];
    pattern.value = undefined;
    imageId.value = "";
    box.value = undefined;
    points.value = [];
    locked.value = [];
    candidates.value = [];
    past.value = [];
    future.value = [];
    dirty.value = false;
    selectionDirty.value = false;
    step.value = 1;
    projectId.value = crypto.randomUUID();
    cloud.value = undefined;
    projectName.value = "未命名";
    paletteId.value = preferredPalette();
    advancedWidth.value = 64;
    selectedBoard.value = "";
    advancedColors.value = 16;
    pitch.value = 2.6;
    chosen.value = null;
    merge.value = undefined;
    mode.value = "";
    timings.value = {};
    normalization.value = undefined;
    resetConstraints();
    gridSelection.value = null;
    error.value = "";
    status.value = "导入图片";
    saveStatus.value = "未保存";
    setActiveProject(projectId.value);
    createdAt.value = Date.now();
    home.value = true;
    making.value = false;
    showProjects.value = false;
    clearTimeout(saveTimer);
    await nextTick();
    drawAll();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    transitioning.value = false;
  }
}
async function go(n: number) {
  making.value = false;
  step.value = n;
  await nextTick();
  drawAll();
}
async function saveAsCopy() {
  if (transitioning.value || uploading.value) return;
  transitioning.value = true;
  try {
    settleTasks(); clearTimeout(saveTimer); saveVersion++;
    await saveSerial.catch(() => {});
    const now = Date.now(), row = { id: crypto.randomUUID(), name: projectName.value + " 副本", createdAt: now, updatedAt: now, project: project() };
    const savedRevision = await saveProject(row, 0);
    restoring = true;
    projectId.value = row.id; projectName.value = row.name; createdAt.value = now;
    cloud.value = undefined;
    storedRevisions.set(row.id, savedRevision); setActiveProject(row.id);
    saveConflict.value = false; error.value = "";
    await nextTick(); restoring = false; saveStatus.value = "已自动保存";
  } catch (e) { error.value = (e as Error).message; }
  finally { restoring = false; transitioning.value = false; }
}
async function currentSnapshot(): Promise<SavedProject> {
  if (!sourceUrl.value && !pattern.value) throw Error("请先导入图片或图纸");
  await flushProject();
  return loadProject(projectId.value);
}
async function openAccountProject(row: SavedProject) {
  transitioning.value = true;
  try {
    settleTasks();
    await flushProject();
    const rows = await listProjects();
    const cached = row.cloud && rows.find(item => item.cloud?.id === row.cloud?.id &&
      item.cloud?.revision === row.cloud?.revision && !item.deleted);
    if (cached) {
      const latest = await loadProject(cached.id);
      await restore(latest.project, latest);
      return;
    }
    // Keep older pending edits as their own local project.
    if (rows.some(item => item.id === row.id)) row.id = crypto.randomUUID();
    const savedRevision = await saveProject(row, 0);
    await restore(row.project, { ...row, revision: savedRevision });
    error.value = "";
  } finally {
    transitioning.value = false;
  }
}
async function rememberCloud(id: string, server: NonNullable<SavedProject["cloud"]>) {
  if (projectId.value !== id) return;
  cloud.value = server;
  autosave(false);
  await flushProject();
}
const importExternal = (file: File) => importAsNewProject(file, false);
const workspaceView = computed(() => showProjects.value ? "directory" : home.value ? "home" : "edit");
watch([workspaceView, initializing], ([view, loading]) => {
  if (!loading && !new URL(location.href).searchParams.has("view")) {
    window.history.replaceState({ ...window.history.state, beadLocalView: view }, "");
  }
});
watch(workspaceView, () => {
  if (!initializing.value && document.getElementById("studio-content")?.getClientRects().length) {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
}, { flush: "post" });
defineExpose({ workspaceView, showHome, openDirectory, flushProject, currentSnapshot, openAccountProject, rememberCloud, adoptPixelArt, importExternal });
</script>
<template>
  <input ref="projectFile" class="visually-hidden" tabindex="-1" aria-label="打开项目" type="file" accept="application/json,.json" @change="openProject"/>
  <main id="studio-content" tabindex="-1" class="studio-main" :class="{ 'design-workspace': !home || showProjects }" :aria-busy="initializing || transitioning || uploading" :inert="initializing || transitioning || uploading">
    <div v-if="initializing" class="notice" role="status">正在恢复项目…</div>
    <div v-if="versionMessage" class="notice" role="status">{{ versionMessage }} <button @click="refreshVersion">保存并刷新</button></div>
    <div v-if="error" role="alert" class="error">{{ error }} <button v-if="saveConflict" @click="saveAsCopy">另存副本</button></div>
    <StudioHome v-if="home && !showProjects" :busy="initializing || transitioning || uploading"
      :resume="sourceUrl || pattern ? projectName : undefined" @resume="resumeEditor" @directory="openDirectory"
      @upload="importExternal" @sample="startTemplate" @project="projectFile?.click()"/>
    <div v-if="!home && !showProjects" class="editor-title">
      <div><button class="back-link" @click="showHome"><ArrowLeft :size="14"/> 工作台</button><h1>{{ projectName }}</h1></div>
      <div class="editor-file-actions">
        <span class="save-state" role="status"><CheckCircle2 :size="14"/> {{ saveStatus }}</span>
        <span v-if="session.user && cloud" class="cloud-state">{{ cloud.pending ? "待同步到账号" : "账号版本 " + cloud.revision }}</span>
        <button @click="projectFile?.click()"><FolderOpen :size="15"/> 打开项目</button>
        <button v-if="sourceUrl || pattern" @click="exportProject"><Download :size="15"/> 备份项目</button>
      </div>
    </div>
    <div v-if="!home && !showProjects && !making" class="palette-choice">
      <label>生成色卡 <select v-model="paletteId" aria-label="生成色卡"><option v-if="!activePalette" :value="paletteId" disabled>历史色卡 · 暂不可用</option><option v-for="p in paletteOptions" :key="p.id" :value="p.id" :disabled="!p.available">{{ p.name }} · {{ p.colors.length }} 色</option></select></label>
      <span v-if="activePalette?.available">{{ activePalette.info.series }}<template v-if="isDatabasePalette(paletteId) && (activePalette.cached || disconnected)"> · 本机缓存</template></span>
      <template v-else>
        <span role="status">{{ activePalette ? "此色卡已停用" : "此色卡版本未缓存" }}。已保存的图纸仍可编辑、导出。</span>
        <button @click="useBuiltInPalette">改用内置 MARD</button>
      </template>
      <label v-if="session.user && isDatabasePalette(paletteId) && activePalette?.available"><input v-model="personalStock" type="checkbox" :disabled="disconnected && !personalStock" /> 仅用已有色号</label>
    </div>
    <ProjectList
      v-if="showProjects"
      :storage="storage"
      :current="projectId"
      :before-action="prepareProjectAction"
      @open="switchProject"
      @create="newProject"
      @close="showProjects = false"
      @rename="
        (id, name) => {
          if (id === projectId) projectName = name;
        }
      "
    />
    <div v-show="!home && !showProjects">
      <div v-if="generating" class="notice">
        正在生成… <button @click="generation.cancel">取消</button>
      </div>
      <nav v-show="!making" class="steps" aria-label="制图步骤">
        <button
          v-for="(s, i) in ['图片与主体', '图纸方案', '编辑与保存']"
          :class="{ active: step === i + 1 }"
          :aria-current="step === i + 1 ? 'step' : undefined"
          :disabled="
            (i === 1 && (!image || selectionDirty || processing || maskStroke || generating)) ||
            (i === 2 && !pattern)
          "
          @click="i === 1 ? comparePreviewPlans() : go(i + 1)"
        >
          <small>0{{ i + 1 }}</small>{{ s }}
        </button>
      </nav>
      <p
        v-if="step === 3 && pattern && !making && pattern.algorithm !== 'studio-template-v1' && ![COLOR_ALGORITHM, REFINED_ALGORITHM, CONSTRAINED_ALGORITHM].some(v => v === pattern?.algorithm)"
        class="palette-note"
      >
        旧版配色，可在「图纸方案」重新生成。
      </p>

      <div
        v-if="replacement"
        class="error"
        role="dialog"
        aria-label="替换当前修改"
      >
        <p>将覆盖当前手工修改，是否继续？</p>
        <button @click="confirmReplace(false)">取消</button
        ><button class="primary" @click="confirmReplace(true)">继续替换</button>
      </div>
      <div v-show="!making" class="notice" role="status">
        {{ processing ? "正在提取…" : status }}
      </div>

      <PixelArtImport v-if="step === 1 && sourceUrl" :key="projectId" :source="sourceUrl" :busy="uploading || processing || generating || transitioning" @adopt="adoptPixelArt" />
      <section v-show="step === 1" class="workspace source-workspace">
        <div class="panel">
          <div class="panel-heading">
            <h2>图片</h2>
            <a v-if="image" href="#bead-preview" class="preview-jump" @click.prevent="jumpToPreview">查看成品预览 ↓</a>
            <label class="upload"
              >＋ 导入图片<input
                aria-label="导入图片"
                type="file"
                accept="image/png,image/jpeg"
                :disabled="uploading || processing"
                @change="upload"
            /></label>
          </div>
          <div v-if="image" class="tools">
            <button
              :class="{ active: selectionMode === 'whole' }"
              @click="whole"
            >
              整张图片</button
            ><button
              :class="{ active: selectionMode === 'object' }"
              @click="objectMode"
            >
              提取主体
            </button>
          </div>
          <div v-if="image && selectionMode === 'object'" class="tools">
            <button
              v-for="[v, l] in [
                ['box', '框选对象'],
                ['keep', '＋ 补选'],
                ['remove', '－ 去除'],
              ]"
              :class="{ active: tool === v }"
              @click="tool = v"
            >
              {{ l }}</button
            ><button :disabled="!points.length" @click="removePoint">
              撤回</button
            ><button :disabled="!box || processing" @click="segment">
              重新提取
            </button>
          </div>
          <div v-if="mask" class="tools">
            <button
              @click="tool = 'mask-add'"
              :class="{ active: tool === 'mask-add' }"
            >
              补回画笔</button
            ><button
              @click="tool = 'mask-remove'"
              :class="{ active: tool === 'mask-remove' }"
            >
              擦除选区</button
            ><label
              >笔刷
              <input
                aria-label="掩码笔刷半径"
                type="range"
                min="2"
                max="36"
                v-model.number="maskRadius" /></label
            ><button :disabled="!maskPast.length" @click="maskUndo">
              撤销修补
            </button>
          </div>
          <label v-if="image" class="selection-toggle"
            ><input
              type="checkbox"
              v-model="showSelection"
              @change="drawSource"
            />
            显示选区</label
          >
          <div class="image-stage">
            <canvas
              v-show="image"
              ref="sourceCanvas"
              @pointerdown="down"
              @pointermove="move"
              @pointerup="up"
              @pointercancel="up"
              @lostpointercapture="up"
            ></canvas>
            <p v-if="!image">导入 JPG / PNG</p>
          </div>
        </div>
        <aside id="bead-preview" ref="previewPanel" class="panel settings proof-settings" tabindex="-1" aria-labelledby="bead-preview-title">
          <div class="panel-heading">
            <h2 id="bead-preview-title">成品预览</h2>
            <span v-if="image" class="preview-scope">{{ selectionDirty || processing || maskStroke ? "选区待确认" : mask ? "当前选区" : "整图试览" }}</span>
          </div>
          <div class="preview-body">
            <div v-if="image" class="preview-recipe">
              <label v-if="!selectedBoard">预览方案
                <select v-model.number="previewPreset" aria-label="预览方案">
                  <option v-for="(recipe, index) in STANDARD_CANDIDATES" :key="recipe.n" :value="index">
                    {{ recipe.label }} · {{ recipe.n }} 格 / {{ recipe.k }} 色
                  </option>
                </select>
              </label>
              <span v-else>{{ BOARDS[selectedBoard].label }} · 平滑 · 最多 {{ advancedColors }} 色</span>
            </div>
            <LiveBeadPreview v-if="previewPattern" v-show="previewReady" :pattern="previewPattern" />
            <PreviewMaterials v-if="previewPattern" v-show="previewReady" :pattern="previewPattern"
              :session="session" :disconnected="disconnected" @adopt="useCurrentPreview" />
            <div v-if="!previewReady" class="preview-placeholder" role="status" aria-live="polite">
              <span class="preview-beads" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
              <p v-if="!image">导入图片后，在这里查看拼豆成品。</p>
              <p v-else-if="uploading || transitioning">正在读取图片…</p>
              <p v-else-if="processing">主体提取完成后将更新预览。</p>
              <p v-else-if="maskStroke">松开画笔即可查看修补效果。</p>
              <p v-else-if="selectionDirty">请在原图上框选主体，或选择「整张图片」。</p>
              <template v-else-if="previewError">
                <p>{{ previewError }}</p><button type="button" @click="previewRetry++">重新预览</button>
              </template>
              <p v-else>{{ generating ? "正在生成图纸…" : "正在排列拼豆…" }}</p>
            </div>
          </div>
          <details v-show="mask && !selectionDirty" class="preview-selection">
            <summary>检查主体选区</summary>
            <div class="subject-preview checker"><canvas ref="subjectCanvas" aria-label="选区透明背景预览"></canvas></div>
          </details>
          <div class="preview-actions">
            <button class="primary" :disabled="!previewEnabled || !previewReady" @click="useCurrentPreview()">
              使用当前方案 <ArrowRight :size="15"/>
            </button>
            <button :disabled="!image || selectionDirty || uploading || processing || generating || maskStroke"
              @click="comparePreviewPlans">比较三个方案</button>
          </div>
        </aside>
      </section>
      <section v-if="step === 2" class="panel">
        <div class="panel-heading">
          <h2>图纸方案</h2>
          <label
            >豆板钉距
            <select v-model.number="pitch">
              <option :value="2.6">2.6 mm</option>
              <option :value="5">5 mm</option>
            </select></label
          >
        </div>
        <p class="palette-note">{{ candidates[0]?.pattern.paletteName }}</p>
        <details class="advanced">
          <summary>自定义</summary>
          <label>豆板布局
            <select v-model="selectedBoard">
              <option value="">指定图纸宽度</option>
              <option v-for="(board, id) in BOARDS" :value="id" :key="id">
                {{ board.label }} · {{ board.width }} × {{ board.height }} 格
              </option>
            </select>
          </label>
          <label v-if="!selectedBoard"
            >宽度
            <select v-model.number="advancedWidth">
              <option v-for="n in GRID_WIDTHS" :value="n">{{ n }} 格</option>
            </select></label
          ><label
            >最多颜色
            <select v-model.number="advancedColors">
              <option v-for="n in COLOR_LIMITS" :value="n">{{ n }} 色</option>
            </select></label
          ><button :disabled="generating || processing || uploading || selectionDirty" @click="customCandidate">{{ generating ? "生成中…" : "生成对比" }}</button>
          <p v-if="selectedBoard">按有效前景等比例适配所选豆板，实际占用格数随图像比例变化。</p>
          <details>
            <summary>细节保护（实验）</summary>
            <RegionPicker v-if="sourceUrl" :key="projectId" :source="sourceUrl" :model-value="roiDraft" @update:model-value="roiDraft = $event; roiDraftChanged = true" />
            <label
              >候选必选色（最多4色）<select
                aria-label="候选必选色"
                multiple
                v-model="requiredDraft"
              >
                <option v-for="c in activePalette?.colors" :value="c.code">
                  {{ c.code }}
                </option>
              </select></label
            ><label v-for="(label, i) in ['左', '上', '右', '下']"
              >{{ label
              }}<input
                type="number"
                :aria-label="'细节区域' + label"
                @input="roiDraftChanged = true"
                min="0"
                max="1"
                step=".05"
                v-model.number="roiDraft[i]" /></label
            ><button @click="applyConstraints(true)">设细节区域</button
            ><button
              @click="
                resetConstraints();
              "
            >
              清除</button
            ><span>{{ roi ? "已设区域" : "未应用区域" }}</span>
            <span v-if="constraintsPending" role="status">设置待应用</span>
            <span role="status">{{ constraintError }}</span
            ><button @click="applyConstraints(false)">应用色号</button
            ><button :disabled="generating || processing || uploading || selectionDirty || constraintsPending" @click="detailCandidate">生成细节方案</button>
          </details>
          <p>平滑保留过渡；色块减少混色，可能损失细线。</p>
        </details>
        <div class="candidates">
          <button
            v-for="c in candidates"
            class="candidate"
            @click="choose(c.pattern)"
          >
            <h3>{{ c.label }}</h3>
            <div class="compare-colors">
              <div>
                <small>原图</small><canvas class="original-preview"></canvas>
              </div>
              <div>
                <small>图纸</small><canvas class="pattern-preview"></canvas>
              </div>
            </div>
            <p>{{ c.pattern.width }} × {{ c.pattern.height }} 格</p>
            <small v-if="c.board">{{ BOARDS[c.board].label }} · 最多 {{ c.pattern.colorLimit }} 色</small>
            <b
              >{{ stats(c.pattern.cells).total }} 颗 ·
              {{ Object.keys(stats(c.pattern.cells).counts).length }} 色</b
            >
            <p>
              约 {{ ((c.pattern.width * pitch) / 10).toFixed(1) }} ×
              {{ ((c.pattern.height * pitch) / 10).toFixed(1) }} cm
            </p>
            <span>使用此方案</span>
          </button>
        </div>
      </section>
      <MakingGuide v-if="step === 3 && pattern && making" :key="[projectId,cloud?.id,cloud?.revision,cloud?.pending].join(':')"
        :pattern="pattern" :project-id="projectId" :storage="storage" :session="session" :cloud="cloud"
        :disconnected="disconnected" @close="making = false"/>
      <section v-if="step === 3 && pattern && !making" class="panel result">
        <div class="panel-heading">
          <h2>编辑图纸</h2>
          <div class="export">
            <button class="making-action" @click="making = true"><Hand :size="15"/> 逐颗制作</button>
            <button :disabled="!past.length" @click="undo()">撤销</button
            ><button :disabled="!future.length" @click="undo(true)">重做</button
            ><button @click="exportProject">下载项目</button
            ><button @click="exportCSV">材料 CSV</button
            ><button @click="openPrint">打印</button
            ><button class="primary" @click="exportPNG">下载图纸 PNG</button>
          </div>
        </div>
        <div class="result-meta">
          <b>{{ pattern.width }} × {{ pattern.height }} 格</b
          ><span
            >{{ count.total }} 颗豆 ·
            {{ Object.keys(count.counts).length }} 色</span
          ><span>{{ pattern.paletteName }}</span
          ><span
            >{{ pattern.algorithm === "studio-template-v1" ? "原创模板" : "取色 · " + (
              pattern.sampling === "dominant" ? "保留色块" : "平滑过渡") }}</span
          >
        </div>
        <details class="advanced">
          <summary>导出设置</summary>
          <label
            >分块
            <select v-model.number="blockSize">
              <option :value="16">16 格</option>
              <option :value="29">29 格</option>
              <option :value="32">32 格</option>
            </select></label
          ><label
            >备料余量
            <input type="number" v-model.number="extra" min="0" max="100" />
            %</label
          >
        </details>
        <ColorReplace
          :pattern="pattern"
          :locked="locked"
          :selection="gridSelection"
          @apply="applyColorReplace"
        />
        <div class="result-body">
          <GridEditor
            :key="projectId"
            :pattern="pattern"
            @selection="gridSelection = $event"
            :chosen="chosen"
            @pick="chosen = $event"
            @stroke="applyStroke"
            @undo="undo()"
            @redo="undo(true)"
          />
          <PalettePanel :key="projectId" :pattern="pattern" :chosen="chosen" :locked="locked" @choose="chosen = $event" @lock="lock" />
        </div>
        <details class="merge-panel">
          <summary>合并少量颜色 · {{ rare.length }} 色</summary>
          <p>锁色可保留细节，避免被合并或替换。</p>
          <button @click="suggest">预览合并</button>
          <div v-if="merge">
            <p>
              减少 {{ Object.keys(merge.mapping).length }} 种颜色，影响
              {{ merge.affected }} 格；总豆数保持不变。
            </p>
            <p v-for="(target, code) in merge.mapping">
              {{ code }}（{{ count.counts[code] }}颗）→ {{ target }}
            </p>
            <canvas id="merge-preview"></canvas>
            <p v-if="!merge.affected">没有可合并的颜色。</p>
            <button
              class="primary"
              :disabled="!merge.affected"
              @click="applyMerge"
            >
              应用合并</button
            ><button @click="merge = undefined">取消</button>
          </div>
        </details>
      </section>
      <details class="details">
        <summary>项目信息</summary>
        <p>版本 {{ BUILD_INFO.buildId }} · {{ BUILD_INFO.builtAt }}</p>
        <p>
          {{ mode || health.mode }} · {{ health.device }} · {{ health.detail }}
        </p>
        <p>{{ timings }}</p>
        <p v-if="pattern?.paletteInfo">
          {{ pattern.paletteInfo.note }} 来源：{{
            pattern.paletteInfo.source
          }}
          · {{ pattern.paletteInfo.license }}
        </p>
        <p>
          草稿保存在当前浏览器地址；下载项目可备份。屏幕颜色与估算尺寸请核对实物。
        </p>
      </details>
      <Teleport to="body"
        ><PrintView
          v-if="printing && exportSnapshot"
          :pattern="exportSnapshot"
          :name="exportName"
          :size="blockSize"
          @close="printing = false"
      /></Teleport>
    </div>
  </main>
</template>
