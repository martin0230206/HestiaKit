<script setup lang="ts">
import { computed, inject } from 'vue'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'
import { toolIslandVariantKey, toolWellClass, type ToolIslandVariant } from './context'

/**
 * 凹槽：淡底、無框的區塊，用於開關格、上傳區、唯讀輸出等。
 *
 * 放在 `ToolIsland` 內時會自動跟著浮島的變體換底色；凹槽永遠不加框線。
 * `Textarea`、`Input` 這類表單元件請改用 `toolWellClass()` 取得同一組樣式。
 *
 * Slots：
 * - 預設：凹槽內容。
 */
const props = withDefaults(
  defineProps<{
    /** 根元素標籤，預設 `div`。 */
    as?: string
    /** 強制指定變體；未指定時沿用所在浮島的變體。 */
    variant?: ToolIslandVariant
    /** 追加到根元素的 class（例如內距、對齊）。 */
    class?: HTMLAttributes['class']
  }>(),
  {
    as: 'div',
    variant: undefined,
    class: undefined,
  },
)

const islandVariant = inject(toolIslandVariantKey, undefined)
const resolvedVariant = computed<ToolIslandVariant>(() => props.variant ?? islandVariant?.value ?? 'default')
</script>

<template>
  <component :is="as" :class="cn('min-w-0 p-3', toolWellClass(resolvedVariant), props.class)">
    <slot />
  </component>
</template>
