<script setup lang="ts">
import { nextTick, provide, ref, watch } from 'vue'
import AppTopBar from '@/components/navigation/AppTopBar.vue'
import SidebarNav from '@/components/navigation/SidebarNav.vue'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { appTopBarInjectionKey } from '@/composables/useAppViewport'
import { useTheme } from '@/composables/useTheme'

/**
 * 應用程式骨架：側欄、手機頂列與主內容區。
 *
 * 主內容區沒有外框也沒有自己的底色，直接露出畫布；工具頁以浮島疊在畫布上。
 * 內容區是直向 flex 容器，工具頁可用 `flex-1` 填滿視窗高度；
 * 內容區以 `--app-content-inset` 公布上下內距總和，供 `ToolPage` 鎖定視窗高度時計算。
 * 最前面提供鍵盤使用者可見的「跳到主要內容」按鈕，按下後焦點移到內容區。
 * 側欄收合狀態會寫入 localStorage（`hestiakit-sidebar-collapsed`），storage 不可用時略過。
 */
const { accentPreference, appliedTheme, preference, setAccent, setTheme } = useTheme()
const sidebarCollapsedStorageKey = 'hestiakit-sidebar-collapsed'

/**
 * 讀取上次的側欄展開狀態。
 *
 * @returns 側欄是否展開；storage 不可用時預設展開。
 */
function readSidebarOpenState() {
  try {
    return window.localStorage.getItem(sidebarCollapsedStorageKey) !== 'true'
  } catch {
    return true
  }
}

const isSidebarOpen = ref(readSidebarOpenState())
watch(isSidebarOpen, (isOpen) => {
  try {
    window.localStorage.setItem(sidebarCollapsedStorageKey, String(!isOpen))
  } catch {
    // Storage can be unavailable in private or restricted browser contexts.
  }
})

provide(appTopBarInjectionKey, true)

const contentElement = ref<HTMLElement | null>(null)

/**
 * 把鍵盤焦點移到主內容區，供「跳到主要內容」使用。
 * 專案使用 hash 路由，無法用 `#id` 錨點連結，因此改以程式移動焦點。
 */
async function focusContent() {
  await nextTick()
  contentElement.value?.focus()
}
</script>

<template>
  <SidebarProvider v-model:open="isSidebarOpen" class="has-data-[variant=inset]:bg-background">
    <button
      type="button"
      class="sr-only z-50 rounded-lg bg-card text-sm focus-visible:px-4! focus-visible:py-2! font-medium text-card-foreground shadow-island focus-visible:not-sr-only focus-visible:fixed focus-visible:top-3 focus-visible:left-3 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      @click="focusContent"
    >
      跳到主要內容
    </button>

    <SidebarNav
      :accent-preference="accentPreference"
      :applied-theme="appliedTheme"
      :theme-preference="preference"
      @update:accent-preference="setAccent"
      @update:theme-preference="setTheme"
    />

    <SidebarInset
      class="min-w-0 bg-transparent md:peer-data-[variant=inset]:m-0 md:peer-data-[variant=inset]:rounded-none md:peer-data-[variant=inset]:shadow-none md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ml-0"
    >
      <AppTopBar />

      <div ref="contentElement" tabindex="-1" class="flex min-w-0 flex-1 flex-col overflow-x-clip p-4 outline-none [--app-content-inset:2rem] md:p-6 md:[--app-content-inset:3rem]">
        <RouterView />
      </div>
    </SidebarInset>
  </SidebarProvider>
</template>
