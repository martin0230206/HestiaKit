<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar'
import { appTopBarActionsId } from '@/composables/useAppViewport'
import { tools } from '@/tools'

/**
 * 手機版面的應用程式頂列：左側選單鈕、中間目前工具名稱、右側頁面動作。
 *
 * 只在側欄切換成抽屜的寬度（768px 以下）顯示，會黏在視窗頂端。
 * 右側容器（id 為 `appTopBarActionsId`）固定存在於 DOM，
 * 供 `ToolPage` 把頁面動作 Teleport 進來；尚未改用 `ToolPage` 的頁面則維持空白。
 * 選單鈕與搬進來的頁面動作按鈕高度與寬度至少 44px，符合觸控目標大小。
 * 工具名稱取自 `src/tools/index.ts`，不另外維護清單。
 */
const route = useRoute()
const { isMobile } = useSidebar()
const currentToolLabel = computed(() => tools.find((tool) => tool.name === route.name)?.label ?? 'HestiaKit')
</script>

<template>
  <div
    v-show="isMobile"
    class="sticky top-0 z-20 flex h-13 shrink-0 items-center gap-2 bg-background/85 px-2 backdrop-blur-md"
  >
    <SidebarTrigger class="size-11 shrink-0" aria-label="開啟工具選單" title="開啟工具選單" />
    <p class="min-w-0 flex-1 truncate text-sm font-medium text-card-foreground" aria-hidden="true">
      {{ currentToolLabel }}
    </p>
    <div
      :id="appTopBarActionsId"
      class="flex shrink-0 items-center gap-1 [&_[data-slot=button]]:min-h-11 [&_[data-slot=button]]:min-w-11"
    ></div>
  </div>
</template>
