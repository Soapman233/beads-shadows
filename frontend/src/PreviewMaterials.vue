<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import { getPatternPalette, planColorReplace, type Pattern } from "./engine";
import { isDatabasePalette } from "./palettes/catalog";
import { platformApi, type AccountSession } from "./platformApi";
import { availableReplacements, matchStock, previewMaterialRows, type VersionStock } from "./previewMaterials";
import PatternPreview from "./PatternPreview.vue";

const props = defineProps<{ pattern: Pattern; session: AccountSession; disconnected: boolean }>();
const emit = defineEmits<{ adopt: [pattern: Pattern] }>();
const reserve = ref(0), refresh = ref(0), error = ref("");
const stock = shallowRef<ReturnType<typeof matchStock>>();
const source = ref(""), target = ref("");
const palette = computed(() => getPatternPalette(props.pattern));
const account = computed(() => props.session.user?.id);
const unavailable = computed(() => {
  if (!account.value) return "登录账号并选择数据库色卡后，可核对实际库存。";
  if (!isDatabasePalette(props.pattern.paletteId)) return "选择与库存对应的数据库色卡，可查看每色缺额。";
  if (!palette.value?.available) return "当前图纸与已发布色卡不匹配，无法核对库存。";
  if (props.disconnected) return "恢复连接后将重新核对账号库存。";
  return "";
});
watch([unavailable, account, () => palette.value?.id, refresh], async (_, __, onCleanup) => {
  stock.value = undefined;
  error.value = "";
  source.value = target.value = "";
  if (unavailable.value || !palette.value) return;
  const version = palette.value;
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  try {
    const result = await platformApi<VersionStock>("/inventory/available-colors/" + version.id.slice(3),
      { signal: controller.signal }, props.session);
    if (!controller.signal.aborted) stock.value = matchStock(version, result);
  } catch (e) {
    if (!controller.signal.aborted) error.value = (e as Error).message;
  }
}, { immediate: true });

const rows = computed(() => previewMaterialRows(props.pattern, stock.value, reserve.value));
const missing = computed(() => rows.value.filter(row => row.missing));
const summary = computed(() => {
  if (!stock.value) return "逐色用量";
  return missing.value.length ? missing.value.length + " 色缺料 · 共缺 " +
    missing.value.reduce((sum, row) => sum + row.missing!, 0) + " 颗" : "库存充足";
});
const candidates = computed(() => stock.value ? availableReplacements(source.value, rows.value, stock.value, reserve.value) : []);
const selected = computed(() => candidates.value.find(c => c.code === target.value));
const comparison = computed(() => selected.value ? planColorReplace(props.pattern, source.value, selected.value.code) : undefined);
watch([() => props.pattern, reserve], () => { source.value = target.value = ""; });
function compare(code: string) {
  source.value = code;
  target.value = candidates.value[0]?.code ?? "";
}
</script>

<template>
  <details class="material-proof">
    <summary><strong>备料核对</strong><span>{{ summary }}</span></summary>
    <div class="material-controls">
      <label>备料余量 <select v-model.number="reserve"><option v-for="n in [0,5,10,15,20]" :key="n" :value="n">{{ n }}%</option></select></label>
      <button v-if="!unavailable" type="button" @click="refresh++">刷新库存</button>
    </div>
    <p v-if="!stock" role="status">{{ unavailable || error || "正在核对账号库存…" }}</p>
    <p v-else-if="stock.size === 0" role="status">此色卡暂无可用库存。</p>
    <table>
      <thead><tr><th scope="col">色号</th><th scope="col">用量</th><th scope="col">含余量</th><th scope="col">库存</th><th scope="col">缺额</th></tr></thead>
      <tbody>
        <tr v-for="row in rows" :key="row.code">
          <th scope="row"><i :style="{background:row.hex}" aria-hidden="true"></i>{{ row.code }}</th>
          <td>{{ row.needed }}</td><td>{{ row.required }}</td><td>{{ row.quantity ?? "—" }}</td>
          <td :class="{short:row.missing}">{{ row.missing ?? "—" }}</td>
        </tr>
      </tbody>
    </table>
    <template v-if="missing.length">
      <label class="pick-source">比较替色
        <select :value="source" @change="compare(($event.target as HTMLSelectElement).value)">
          <option value="">选择缺料色号</option>
          <option v-for="row in missing" :key="row.code" :value="row.code">{{ row.code }} · 缺 {{ row.missing }} 颗</option>
        </select>
      </label>
      <p v-if="source && !candidates.length" role="status">同色卡暂无库存足够的替色。可切换较小的预览方案重新核对。</p>
      <template v-if="candidates.length">
        <label class="pick-source">替代色号
          <select v-model="target"><option v-for="color in candidates" :key="color.code" :value="color.code">
            {{ color.code }} · 库存 {{ color.quantity }} 颗
          </option></select>
        </label>
        <template v-if="selected && comparison">
          <div class="material-compare">
            <div><b>原方案 · {{ source }}</b><PatternPreview :pattern="pattern"/></div>
            <div><b>替色后 · {{ target }}</b><PatternPreview :pattern="comparison.pattern"/></div>
          </div>
          <p>{{ comparison.affected }} 格改用 {{ target }}，共需备 {{ selected.required }} 颗，库存 {{ selected.quantity }} 颗。</p>
          <button type="button" @click="emit('adopt', comparison.pattern)">使用替色方案</button>
        </template>
      </template>
    </template>
  </details>
</template>

<style scoped>
.material-proof { margin-top:12px; border-top:1px solid var(--line,#d7cddd); padding-top:8px; color:var(--ink,#292330); font-size:12px; }
.material-proof summary { cursor:pointer; padding:5px 0; }
.material-proof summary span { margin-left:8px; color:#675171; }
.material-controls,.pick-source { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin:8px 0; }
.material-proof button,.material-proof select { min-height:32px; font-size:12px; }
.material-proof table { width:100%; border-collapse:collapse; font-variant-numeric:tabular-nums; }
.material-proof :is(td,th) { text-align:right; padding:4px 2px; border-bottom:1px solid #e4dfe6; }
.material-proof th:first-child { text-align:left; overflow-wrap:anywhere; max-width:9ch; }
.material-proof th i { display:inline-block; width:.85em; height:.85em; margin-right:4px; vertical-align:middle; border:1px solid #0003; border-radius:50%; }
.material-proof .short { color:#944622; font-weight:bold; }
.material-compare { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
.material-compare > div { min-width:0; }
.material-proof p { margin:6px 0; }
</style>
