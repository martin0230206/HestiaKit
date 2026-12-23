<script setup lang="ts">
import { computed, provide, useId } from 'vue'
import { cn } from '@/lib/utils'
import type { HTMLAttributes } from 'vue'
import { toolIslandVariantKey, type ToolIslandVariant } from './context'

/**
 * 浮島：畫布上一張柔和浮起的卡片，靠底色與陰影分層，不加框線。
 *
 * 規則：浮島內不要再放浮島；需要分區時使用 `ToolWell`（凹槽）。
 * 每頁只有「結果島」（`variant="result"`）帶主色。
 *
 * Slots：
 * - `actions`：標題列右側的動作（例如「清空」）。手機版面（768px 以下）按鈕高度與寬度至少 40px。
 * - 預設：內容。內容區是直向 flex 容器，子元素加上 `flex-1` 即可填滿浮島高度。
 * - `footer`：頁尾，通常放 `ToolActionBar`（狀態與主要動作）。
 *   頁尾內容被移到手機浮動動作條時，頁尾會自動收合。
 */
const props = withDefaults(
  defineProps<{
    /** 外觀變體：`default` 一般浮島、`result` 結果島。 */
    variant?: ToolIslandVariant
    /** 島標題，會輸出為 `h2` 並作為這個區塊的無障礙名稱。 */
    title?: string
    /** 根元素標籤，預設 `section`。 */
    as?: string
    /** 追加到根元素的 class。 */
    class?: HTMLAttributes['class']
  }>(),
  {
    variant: 'default',
    title: undefined,
    as: 'section',
    class: undefined,
  },
)

const titleId = useId()

provide(
  toolIslandVariantKey,
  computed(() => props.variant),
)
</script>

<template>
  <component
    :is="as"
    :aria-labelledby="title ? titleId : undefined"
    :data-variant="variant"
    :class="
      cn(
        'flex min-w-0 flex-col gap-3 rounded-2xl p-4 text-card-foreground shadow-island md:p-5',
        variant === 'result'
          ? 'bg-island-result ring-1 ring-primary/20'
          : 'bg-card dark:ring-1 dark:ring-foreground/5',
        props.class,
      )
    "
  >
    <header v-if="title || $slots.actions" class="flex min-h-8 items-center justify-between gap-3">
      <h2 v-if="title" :id="titleId" class="min-w-0 truncate text-sm font-medium">{{ title }}</h2>
      <div
        v-if="$slots.actions"
        class="ml-auto flex shrink-0 items-center gap-1 max-[768px]:[&_[data-slot=button]]:min-h-10 max-[768px]:[&_[data-slot=button]]:min-w-10"
      >
        <slot name="actions" />
      </div>
    </header>

    <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      <slot />
    </div>

    <footer v-if="$slots.footer" class="min-w-0 empty:hidden">
      <slot name="footer" />
    </footer>
  </component>
</template>
