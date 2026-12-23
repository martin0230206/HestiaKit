<script lang="ts">
/**
 * 狀態的語氣：`neutral` 中性、`success` 成功、`error` 錯誤。
 */
export type ToolStatusTone = 'neutral' | 'success' | 'error'
</script>

<script setup lang="ts">
import { CircleAlertIcon } from '@lucide/vue'
import ToolStats from './ToolStats.vue'

/**
 * 狀態列：前導（圓點或圖示）加文字，後面可接統計。
 *
 * 狀態不只靠顏色表達：錯誤使用警示圖示，其餘使用圓點，並一律搭配文字。
 * 文字區是 `role="status"` 的 live region，內容改變時會由輔助科技禮貌地讀出；
 * 統計放在 live region 之外，避免每次輸入都被朗讀。
 * 「已複製」這類暫時訊息請直接換掉 `text` 與 `tone`，在同一位置短暫顯示。
 *
 * Slots：
 * - `stats`：自訂統計內容（例如強度量表）。一般的「數字加單位」統計請改用 `stats` prop，排版才會一致。
 */
withDefaults(
  defineProps<{
    /** 語氣，決定圓點或圖示與文字顏色。 */
    tone?: ToolStatusTone
    /** 狀態文字。 */
    text: string
    /** 統計項目，每一項是一段完整文字（例如 `12 字元`），以間距分隔顯示。 */
    stats?: string[]
    /** 隱藏文字前的圓點（錯誤語氣的警示圖示仍會顯示），適合文字後面已有量表這類圖形的情況。 */
    hideIndicator?: boolean
  }>(),
  {
    tone: 'neutral',
    stats: undefined,
    hideIndicator: false,
  },
)
</script>

<template>
  <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
    <p
      role="status"
      aria-live="polite"
      class="flex min-w-0 items-center gap-2 text-sm"
      :class="tone === 'error' ? 'text-destructive' : 'text-foreground'"
    >
      <CircleAlertIcon v-if="tone === 'error'" class="size-4 shrink-0" aria-hidden="true" />
      <span
        v-else-if="!hideIndicator"
        class="size-2 shrink-0 rounded-full"
        :class="tone === 'success' ? 'bg-success' : 'bg-muted-foreground/50'"
        aria-hidden="true"
      ></span>
      <span class="min-w-0 wrap-break-word">{{ text }}</span>
    </p>
    <div v-if="$slots.stats" class="flex min-w-0 items-center text-xs text-muted-foreground tabular-nums">
      <slot name="stats" />
    </div>
    <ToolStats v-else-if="stats?.length" :items="stats" />
  </div>
</template>
