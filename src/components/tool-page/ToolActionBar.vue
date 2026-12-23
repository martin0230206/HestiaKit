<script setup lang="ts">
import { computed, inject, onBeforeUnmount } from 'vue'
import { toolPageContextKey } from './context'

/**
 * 動作列：左邊放狀態（`ToolStatus`），右邊放主要動作（通常是「複製」）。
 *
 * 一般放在結果島的 `footer` slot。位於 `ToolPage` 內且為手機版面時，
 * 整列會 Teleport 到頁面底部的浮動動作條（同一組 DOM 節點搬移，不會重新掛載），
 * `ToolPage` 會自動保留底部內距。每頁請只放一個會浮動的動作列。
 * 不在 `ToolPage` 內使用時永遠留在原位。
 *
 * Slots：
 * - 預設：左側內容，通常是 `ToolStatus`。
 * - `actions`：右側動作按鈕。每頁只有一顆實心主色按鈕。slot prop `compact` 在手機版面為 `true`，
 *   此時請把次要按鈕切成只有圖示並提供 `aria-label`（比照 `ToolPage` 的 `actions` slot）。
 *
 * 手機版面（768px 以下）`actions` 內的按鈕高度與寬度至少 44px，符合觸控目標大小。
 */
const props = withDefaults(
  defineProps<{
    /** 手機版面是否移到底部浮動動作條；設為 `false` 則永遠留在原位。 */
    floatOnMobile?: boolean
  }>(),
  {
    floatOnMobile: true,
  },
)

const page = inject(toolPageContextKey, undefined)
const unregister = props.floatOnMobile ? page?.registerActionBar() : undefined
const isFloating = computed(() => Boolean(page && props.floatOnMobile && page.isMobile.value))
const isCompact = computed(() => Boolean(page?.isMobile.value))

onBeforeUnmount(() => unregister?.())
</script>

<template>
  <Teleport defer :to="page?.actionBarSelector ?? 'body'" :disabled="!isFloating">
    <div class="flex min-w-0 flex-1 items-center justify-between gap-3">
      <div class="min-w-0 flex-1">
        <slot />
      </div>
      <div
        v-if="$slots.actions"
        class="flex shrink-0 items-center gap-2"
        :class="isCompact ? '[&_[data-slot=button]]:min-h-11 [&_[data-slot=button]]:min-w-11' : ''"
      >
        <slot name="actions" :compact="isCompact" />
      </div>
    </div>
  </Teleport>
</template>
