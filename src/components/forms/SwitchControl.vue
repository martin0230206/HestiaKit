<script setup lang="ts">
import { Switch } from '@/components/ui/switch'

/**
 * 開關控制：整個範圍都可以點擊的開關，透過 `v-model` 雙向綁定開關狀態。
 *
 * 外觀由 `variant` 決定：
 * - `well`（預設）：無框的凹槽，左側是名稱與說明，右側是開關，適合放在浮島內的設定清單。
 * - `pill`：膠囊，開關在前、名稱在後，適合直接浮在畫布上的選項列；
 *   `description` 不顯示在畫面上，改作為滑鼠提示（`title`）。
 */
withDefaults(
  defineProps<{
    /** 開關名稱，同時作為無障礙名稱。 */
    label: string
    /** 輔助說明：`well` 顯示在名稱下方，`pill` 作為滑鼠提示。 */
    description?: string
    /** 外觀：`well` 凹槽格（預設）或 `pill` 膠囊。 */
    variant?: 'well' | 'pill'
  }>(),
  {
    description: undefined,
    variant: 'well',
  },
)

const model = defineModel<boolean>({ required: true })
</script>

<template>
  <label
    v-if="variant === 'pill'"
    class="flex h-10 cursor-pointer items-center gap-2.5 rounded-full bg-foreground/[0.06] pr-4 pl-3 text-sm text-foreground transition-colors duration-150 ease-out hover:bg-foreground/10 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 motion-reduce:transition-none"
    :title="description"
  >
    <Switch v-model="model" :aria-label="label" />
    <span class="whitespace-nowrap">{{ label }}</span>
  </label>
  <label
    v-else
    class="flex min-h-14 items-center justify-between gap-4 rounded-lg bg-muted px-4 py-2.5 text-card-foreground transition-colors duration-150 ease-out hover:bg-foreground/[0.07] motion-reduce:transition-none"
  >
    <span class="grid min-w-0 gap-0.5">
      <span class="text-sm font-medium">{{ label }}</span>
      <span v-if="description" class="text-xs text-muted-foreground">{{ description }}</span>
    </span>
    <Switch v-model="model" :aria-label="label" />
  </label>
</template>
