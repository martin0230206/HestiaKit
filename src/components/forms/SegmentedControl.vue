<script setup lang="ts" generic="T extends string">
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

/**
 * 分段控制：膠囊外觀的單選群組，選中項使用主色系淡底。
 *
 * 預設撐滿容器寬度、各選項等寬，寬度 620px 以下改為直向堆疊；
 * `fit` 為 `true` 時改為依內容寬度的單列膠囊，適合放在 `ToolPage` 的選項列。
 * 手機版面（768px 以下）每個選項高 40px，點擊區再向上下各延伸 4px（合計 48px）。
 * 透過 `v-model` 雙向綁定目前的選項值；使用者無法取消選取。
 */
withDefaults(
  defineProps<{
    /** 是否停用整組控制。 */
    disabled?: boolean
    /** 群組名稱，顯示在上方並作為無障礙名稱。 */
    label: string
    /** 可選的項目。 */
    options: Array<{ label: string; value: T }>
    /** 只在視覺上隱藏 `label`（輔助科技仍會讀出），適合選項本身已足夠說明的情況。 */
    hideLabel?: boolean
    /** 依內容寬度顯示成單列膠囊，不撐滿容器也不堆疊。 */
    fit?: boolean
  }>(),
  {
    disabled: false,
    hideLabel: false,
    fit: false,
  },
)

const model = defineModel<T>({ required: true })

/**
 * 把 ToggleGroup 回傳的值寫回 model；忽略空值，避免使用者點擊已選項目時取消選取。
 *
 * @param value ToggleGroup 發出的新值。
 */
function updateModel(value: unknown) {
  if (typeof value === 'string' && value) {
    model.value = value as T
  }
}
</script>

<template>
  <fieldset class="grid min-w-0" :class="hideLabel ? '' : 'gap-2'" :disabled="disabled">
    <legend class="text-sm font-medium text-foreground" :class="hideLabel ? 'sr-only' : ''">{{ label }}</legend>
    <ToggleGroup
      type="single"
      :spacing="1"
      class="segmented-control__options rounded-[1.25rem] bg-foreground/[0.06] p-1"
      :class="fit ? 'segmented-control__options--fit w-fit max-w-full' : 'w-full'"
      :model-value="model"
      :disabled="disabled"
      :style="{ '--segmented-option-count': options.length }"
      @update:model-value="updateModel"
    >
      <ToggleGroupItem
        v-for="option in options"
        :key="option.value"
        class="relative h-8 w-full rounded-full px-3.5 text-sm after:absolute after:inset-x-0 after:-inset-y-1 max-[768px]:h-10 text-muted-foreground transition-[color,background-color] duration-150 ease-out hover:bg-foreground/5 hover:text-foreground data-[state=on]:bg-accent data-[state=on]:text-accent-foreground data-[state=on]:ring-1 data-[state=on]:ring-primary/20 data-[state=on]:hover:bg-accent data-[state=on]:hover:text-accent-foreground motion-reduce:transition-none"
        :value="option.value"
      >
        {{ option.label }}
      </ToggleGroupItem>
    </ToggleGroup>
  </fieldset>
</template>

<style scoped>
.segmented-control__options {
  display: grid;
  grid-template-columns: repeat(var(--segmented-option-count), minmax(0, 1fr));
}

.segmented-control__options--fit {
  grid-template-columns: repeat(var(--segmented-option-count), auto);
}

@media (max-width: 620px) {
  .segmented-control__options:not(.segmented-control__options--fit) {
    grid-template-columns: 1fr;
  }
}
</style>
