<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ArrowUpRight, BookOpen, Boxes, Cloud, Hammer, HardDrive, Mail, Settings, ShoppingBag, Users, WandSparkles } from "@lucide/vue";
import { workspaceViews, type WorkspaceView } from "./workspaceViews";
import type { AccountSession } from "./platformApi";

const props = defineProps<{
  screen: WorkspaceView;
  session: AccountSession;
  available: boolean;
  localView?: "home" | "directory" | "edit";
  busy: boolean;
  disconnected: boolean;
  recoverable: boolean;
}>();
const emit = defineEmits<{ navigate: [view: WorkspaceView]; local: [place: "home" | "directory"]; restore: [] }>();
const menu = ref<HTMLDetailsElement>();
const menuIcons = { library: BookOpen, cloud: Cloud, inventory: Boxes, workshop: Hammer, ai: WandSparkles,
  collab: Users, inbox: Mail, shop: ShoppingBag, admin: Settings };
type MenuView = keyof typeof menuIcons;
const primary = computed<MenuView[]>(() => props.session.user ? ["library", "cloud"] : ["library"]);
const secondary = computed<MenuView[]>(() => {
  if (!props.session.user) return [];
  const views: MenuView[] = ["inventory", "workshop", "ai", "collab", "inbox", "shop"];
  if (props.session.user?.role === "admin") views.push("admin");
  return views;
});
function closeMenu() { if (menu.value) menu.value.open = false; }
function outside(event: Event) {
  if (menu.value && !menu.value.contains(event.target as Node)) closeMenu();
}
function escape() {
  if (menu.value?.open) {
    closeMenu();
    menu.value.querySelector("summary")?.focus();
  }
}
function go(view: WorkspaceView) {
  closeMenu();
  emit("navigate", view);
}
watch(() => props.screen, closeMenu);
onMounted(() => {
  document.addEventListener("pointerdown", outside);
  document.addEventListener("focusin", outside);
});
onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", outside);
  document.removeEventListener("focusin", outside);
});
</script>

<template>
  <header class="studio-header">
    <a class="workspace-skip" :href="screen === 'editor' ? '#studio-content' : '#online-content'">跳到主要内容</a>
    <div class="studio-bar workspace-bar">
      <button class="brand-lockup" aria-label="豆影工作台" :disabled="busy" @click="emit('local', 'home')">
        <span class="brand-mark" aria-hidden="true"><i v-for="i in 9" :key="i"></i></span>
        <span class="brand-name">豆影<small>BEAD STUDIO</small></span>
      </button>
      <nav class="workspace-links" aria-label="工作区" @keydown.esc="escape">
        <button :disabled="busy" :aria-current="screen === 'editor' && localView !== 'directory' ? 'page' : undefined"
          @click="emit('local', 'home')">工作台</button>
        <button :disabled="busy" :aria-current="screen === 'editor' && localView === 'directory' ? 'page' : undefined"
          @click="emit('local', 'directory')">项目档案</button>
        <template v-if="available">
          <button v-for="view in primary" :key="view" class="wide-link" :disabled="busy || disconnected"
            :aria-current="screen === view ? 'page' : undefined" @click="go(view)">{{ workspaceViews[view] }}</button>
          <details ref="menu" class="workspace-menu" :class="{ 'compact-menu': !session.user }">
            <summary :class="{ selected: secondary.some(view => view === screen), 'compact-selected': primary.some(view => view === screen) }" aria-label="更多工具">更多<span class="wide-label">工具</span></summary>
            <div class="workspace-menu-list">
              <button v-for="view in primary" :key="view" class="narrow-link" :disabled="busy || disconnected"
                :aria-current="screen === view ? 'page' : undefined" @click="go(view)"><component :is="menuIcons[view]" :size="16" aria-hidden="true"/>{{ workspaceViews[view] }}</button>
              <button v-for="view in secondary" :key="view" :disabled="busy || disconnected"
                :aria-current="screen === view ? 'page' : undefined" @click="go(view)"><component :is="menuIcons[view]" :size="16" aria-hidden="true"/>{{ workspaceViews[view] }}</button>
            </div>
          </details>
        </template>
      </nav>
      <div class="workspace-account">
        <button v-if="recoverable && !session.user && available" :disabled="busy || disconnected" @click="emit('restore')">恢复工作区</button>
        <button v-if="session.user" class="workspace-profile" :disabled="busy || disconnected"
          :aria-current="screen === 'profile' ? 'page' : undefined" :aria-label="'个人设置 · ' + session.user.nickname" @click="go('profile')">
          <span class="workspace-avatar" aria-hidden="true">{{ [...session.user.nickname][0] || '豆' }}</span>
          <span class="workspace-name">{{ session.user.nickname }}</span>
        </button>
        <button v-else-if="available" :disabled="busy || disconnected" class="workspace-signin" :aria-current="screen === 'login' ? 'page' : undefined" @click="go('login')">登录 <ArrowUpRight :size="15" aria-hidden="true"/></button>
        <span v-else class="workspace-id"><HardDrive :size="15" aria-hidden="true" /> <span>本机工作区</span></span>
      </div>
    </div>
  </header>
</template>
