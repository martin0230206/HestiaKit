<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useEventListener } from '@vueuse/core'
import { SearchIcon, ShieldCheckIcon } from '@lucide/vue'
import ThemeToggle from '@/components/theme/ThemeToggle.vue'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'
import type { AppliedTheme, DarkAccentPreference, ThemePreference } from '@/composables/useTheme'
import { toolCategories, tools } from '@/tools'
import { groupToolsByCategory } from '@/utils/toolSearch'

/**
 * 側欄導覽：品牌列、工具搜尋、依分類列出的工具，以及底部的隱私說明與主題切換。
 *
 * 工具清單只由 `src/tools/index.ts` 產生。搜尋字串只保存在記憶體，不寫入任何 storage。
 *
 * 鍵盤操作：
 * - Ctrl+K（macOS 為 ⌘K）：必要時展開或開啟側欄，並聚焦搜尋框。
 * - 搜尋框內按 Enter：前往第一個符合的工具，並把焦點移到該頁的標題（h1）。
 * - 搜尋框內按 Esc：清空搜尋，焦點留在搜尋框。
 *
 * 搜尋結果數量（含找不到的情況）透過只給輔助科技的 `role="status"` 區域讀出。
 *
 * 可觀察的副作用：在 `window` 註冊 keydown 監聽（元件卸載時移除）；路由改變時關閉手機版的側欄抽屜。
 */
defineProps<{
  /** 深色主題目前的強調色。 */
  accentPreference: DarkAccentPreference
  /** 目前實際套用的主題（已解析「跟隨系統」）。 */
  appliedTheme: AppliedTheme
  /** 使用者選擇的主題偏好。 */
  themePreference: ThemePreference
}>()

const emit = defineEmits<{
  /** 使用者選了另一個深色強調色。 */
  'update:accentPreference': [preference: DarkAccentPreference]
  /** 使用者選了另一個主題偏好。 */
  'update:themePreference': [preference: ThemePreference]
}>()

const route = useRoute()
const router = useRouter()
const { isMobile, open, openMobile, setOpen, setOpenMobile } = useSidebar()
const brandIconUrl = `${import.meta.env.BASE_URL}brand/hestiakit-icon-b.png`

const searchQuery = ref('')
const searchField = ref<HTMLElement | null>(null)
const toolGroups = computed(() => groupToolsByCategory(toolCategories, tools, searchQuery.value))
/** 給輔助科技的搜尋結果摘要；沒有輸入搜尋字串時為空字串，不會被朗讀。 */
const searchStatus = computed(() => {
  if (!searchQuery.value.trim()) {
    return ''
  }

  const count = toolGroups.value.reduce((total, group) => total + group.tools.length, 0)

  return count > 0 ? `找到 ${count} 個工具` : '找不到符合的工具'
})
const isApplePlatform = typeof navigator !== 'undefined' && /mac|iphone|ipad|ipod/i.test(navigator.userAgent)
const searchShortcutLabel = isApplePlatform ? '⌘K' : 'Ctrl\u00a0K'
const searchShortcutAria = isApplePlatform ? 'Meta+K' : 'Control+K'

/**
 * 取得搜尋框的 input 元素。側欄在手機是抽屜、桌面是固定欄，元素會隨之重新建立。
 */
function getSearchInput() {
  return searchField.value?.querySelector<HTMLInputElement>('input') ?? null
}

/**
 * 展開（或開啟）側欄並聚焦搜尋框。
 *
 * 手機抽屜開啟時搜尋框才會建立，而且抽屜會先把焦點移到內部第一個可聚焦元素，
 * 因此等畫面更新後再延到下一個工作階段聚焦；搜尋框尚未出現時會短暫重試。
 */
async function focusSearch() {
  if (isMobile.value) {
    if (!openMobile.value) {
      setOpenMobile(true)
    }
  } else if (!open.value) {
    setOpen(true)
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 0 : 40))

    const input = getSearchInput()

    if (input) {
      input.focus()
      input.select()

      if (document.activeElement === input) {
        return
      }
    }
  }
}

/** 清空搜尋，焦點維持原狀（在搜尋框內按 Esc 時焦點留在搜尋框）。 */
function resetSearch() {
  searchQuery.value = ''
}

/**
 * 把焦點移到主內容區的頁面標題（h1）；找不到標題時改聚焦主內容容器。
 *
 * 手機抽屜關閉時會把焦點還給開啟它的按鈕，因此在短時間內重試數次，直到焦點確實落在目標上。
 */
async function focusPageHeading() {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 0 : 120))

    const target =
      document.querySelector<HTMLElement>('main h1[tabindex="-1"]') ??
      document.querySelector<HTMLElement>('main [tabindex="-1"]')

    if (!target) {
      continue
    }

    target.focus({ preventScroll: true })

    // 手機抽屜仍在關閉動畫中時，焦點之後還會被移回選單鈕，所以抽屜關閉後要再確認一次。
    if (document.activeElement === target && !(isMobile.value && attempt < 3)) {
      return
    }
  }
}

/**
 * 前往第一個符合搜尋的工具、清空搜尋，並在換頁後把焦點移到該頁標題。
 * 沒有符合的工具時不做任何事。
 */
async function openFirstMatch() {
  const firstTool = toolGroups.value[0]?.tools[0]

  if (!firstTool || !searchQuery.value.trim()) {
    return
  }

  resetSearch()
  setOpenMobile(false)
  await router.push({ name: firstTool.name })
  await focusPageHeading()
}

/**
 * 處理搜尋框內的按鍵：Enter 前往第一個符合的工具；Esc 清空搜尋（焦點留在搜尋框）。
 * Esc 會停止冒泡，避免同時關閉手機版的側欄抽屜。
 *
 * @param event 搜尋框的 keydown 事件。
 */
function handleSearchKeydown(event: KeyboardEvent) {
  if (event.isComposing) {
    return
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    void openFirstMatch()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    resetSearch()
  }
}

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  const hasShortcutModifier = isApplePlatform ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey

  if (hasShortcutModifier && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    void focusSearch()
  }
})

// 側欄收合成圖示模式時搜尋框會隱藏，清空搜尋以免圖示清單在看不到原因的情況下被過濾。
watch(open, (isOpen) => {
  if (!isOpen) {
    searchQuery.value = ''
  }
})

watch(
  () => route.fullPath,
  () => setOpenMobile(false),
)
</script>

<template>
  <Sidebar variant="inset" collapsible="icon" aria-label="工具選單" class="[&_[data-slot=sidebar-inner]]:bg-transparent">
    <SidebarHeader class="gap-3 p-2">
      <div class="flex items-center gap-1 group-data-[collapsible=icon]:justify-center">
        <SidebarMenu class="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" as-child class="rounded-2xl hover:bg-foreground/5 active:bg-foreground/5">
              <RouterLink :to="{ name: 'password-generator' }">
                <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <img :src="brandIconUrl" alt="" width="28" height="28" class="size-7" />
                </span>
                <span class="grid min-w-0 flex-1 text-left leading-tight">
                  <span class="truncate font-semibold text-card-foreground" translate="no">HestiaKit</span>
                  <span class="truncate text-xs text-muted-foreground">隱私優先工具箱</span>
                </span>
              </RouterLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <SidebarTrigger
          class="size-8 shrink-0 rounded-lg"
          aria-label="收合或展開功能列"
          title="收合或展開功能列"
        />
      </div>

      <div ref="searchField" class="relative group-data-[collapsible=icon]:hidden" role="search">
        <SearchIcon
          class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <SidebarInput
          v-model="searchQuery"
          type="search"
          name="tool-search"
          class="h-9 rounded-full border-transparent bg-foreground/5 pr-14 pl-9 dark:bg-foreground/5 [&::-webkit-search-cancel-button]:hidden"
          placeholder="搜尋工具…"
          aria-label="搜尋工具"
          :aria-keyshortcuts="searchShortcutAria"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          enterkeyhint="go"
          @keydown="handleSearchKeydown"
        />
        <kbd
          class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-sans text-xs text-muted-foreground"
          aria-hidden="true"
        >
          {{ searchShortcutLabel }}
        </kbd>
      </div>

      <SidebarMenu class="hidden group-data-[collapsible=icon]:flex">
        <SidebarMenuItem>
          <SidebarMenuButton
            class="rounded-full hover:bg-foreground/5"
            :tooltip="`搜尋工具（${searchShortcutLabel}）`"
            aria-label="搜尋工具"
            @click="focusSearch"
          >
            <SearchIcon aria-hidden="true" />
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarHeader>

    <SidebarContent class="gap-1">
      <p role="status" class="sr-only">{{ searchStatus }}</p>
      <SidebarGroup v-for="group in toolGroups" :key="group.category.id">
        <SidebarGroupLabel class="px-3">{{ group.category.label }}</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem v-for="tool in group.tools" :key="tool.name">
              <SidebarMenuButton
                as-child
                :is-active="route.name === tool.name"
                :tooltip="tool.label"
                class="h-9 rounded-full px-3 transition-[width,height,padding,color] duration-150 ease-out hover:bg-foreground/5 active:bg-foreground/5 data-active:hover:bg-sidebar-accent motion-reduce:transition-none"
              >
                <RouterLink :to="{ name: tool.name }" :aria-current="route.name === tool.name ? 'page' : undefined">
                  <component :is="tool.icon" aria-hidden="true" />
                  <span>{{ tool.label }}</span>
                </RouterLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>

      <p
        v-if="toolGroups.length === 0"
        aria-hidden="true"
        class="px-5 py-6 text-sm text-muted-foreground group-data-[collapsible=icon]:hidden"
      >
        找不到符合的工具
      </p>
    </SidebarContent>

    <SidebarFooter class="gap-2 p-2">
      <p class="flex items-center gap-2 overflow-hidden px-3 text-xs whitespace-nowrap text-muted-foreground group-data-[collapsible=icon]:hidden">
        <ShieldCheckIcon class="size-4 shrink-0" aria-hidden="true" />
        資料不會離開這台裝置
      </p>
      <ThemeToggle
        :accent-preference="accentPreference"
        :applied-theme="appliedTheme"
        :model-value="themePreference"
        @update:accent-preference="emit('update:accentPreference', $event)"
        @update:model-value="emit('update:themePreference', $event)"
      />
    </SidebarFooter>

    <SidebarRail />
  </Sidebar>
</template>
