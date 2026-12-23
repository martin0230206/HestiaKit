<script setup lang="ts">
import { computed } from 'vue'
import { Slider } from '@/components/ui/slider'

/**
 * 範圍控制：名稱、目前數值膠囊與滑桿，以 1 為間隔。
 *
 * 透過 `v-model` 雙向綁定數值。
 */
const props = defineProps<{
  /** 是否停用。 */
  disabled?: boolean
  /** 控制名稱，同時作為滑桿握把（role="slider"）的無障礙名稱。 */
  label: string
  /** 最小值。 */
  min: number
  /** 最大值。 */
  max: number
  /** 接在數值後面的單位文字。 */
  suffix?: string
}>()

const model = defineModel<number>({ required: true })
const sliderValue = computed<number[]>({
  get: () => [model.value],
  set: (value) => {
    model.value = value[0] ?? props.min
  },
})
</script>

<template>
  <fieldset class="grid min-w-0 gap-3" :disabled="disabled">
    <div class="flex items-center justify-between gap-3">
      <legend class="text-sm font-medium text-foreground">{{ label }}</legend>
      <output class="rounded-full bg-accent px-3 py-0.5 text-sm font-medium text-accent-foreground tabular-nums">
        {{ model }}{{ suffix }}
      </output>
    </div>
    <Slider v-model="sliderValue" :thumb-label="label" :disabled="disabled" :min="min" :max="max" :step="1" />
  </fieldset>
</template>
