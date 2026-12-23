<script setup lang="ts">
import { inject } from 'vue'
import { toolPageContextKey } from './context'

/**
 * 兩張浮島的並排版面：lg 以上左右並排，以下上下堆疊，間距 16px。
 *
 * 所在的 `ToolPage` 設定 `fill` 時，lg 以上會撐滿剩餘視窗高度，兩張浮島等高。
 *
 * Slots：
 * - `start`：第一張浮島（通常是輸入）。
 * - `divider`：兩島之間的控制（例如圓形交換鈕）；並排時垂直置中，堆疊時水平置中。
 * - `end`：第二張浮島（通常是結果）。
 */
const page = inject(toolPageContextKey, undefined)
</script>

<template>
  <div
    class="grid min-w-0 gap-4"
    :class="[
      $slots.divider ? 'lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]' : 'lg:grid-cols-2',
      page?.fill.value ? 'lg:flex-1 lg:grid-rows-[1fr]' : '',
    ]"
  >
    <slot name="start" />
    <div v-if="$slots.divider" class="-my-2 flex items-center justify-center lg:-mx-2 lg:my-0">
      <slot name="divider" />
    </div>
    <slot name="end" />
  </div>
</template>
