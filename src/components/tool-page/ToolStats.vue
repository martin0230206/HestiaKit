<script setup lang="ts">
/**
 * 統計列：把數個「數字加單位」的統計排成一列，項目之間只用間距分隔，不加分隔符號。
 *
 * 用在浮島頁尾（例如輸入島的字元數），或由 `ToolStatus` 的 `stats` prop 自動輸出。
 * 純顯示用，不是 live region，內容改變不會被輔助科技朗讀。
 */
defineProps<{
  /** 統計項目，每一項是一段完整的文字，例如 `9 字元`、`重複 3`。空字串會被略過。 */
  items: string[]
}>()
</script>

<template>
  <ul class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
    <template v-for="(item, index) in items" :key="index">
      <li v-if="item" class="whitespace-nowrap">{{ item }}</li>
    </template>
  </ul>
</template>
