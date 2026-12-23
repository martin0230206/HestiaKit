<script setup lang="ts">
import { ref } from 'vue'
import { HistoryIcon, Trash2Icon } from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { useIsMobileViewport } from '@/composables/useAppViewport'
import type { Base64HistoryRecord } from '@/composables/useBase64'

/**
 * Base64 轉換紀錄：一顆顯示筆數的觸發鈕，加上按下後才滑出的紀錄面板。
 *
 * 面板在桌面從右側、手機（768px 以下）從底部滑出，任何寬度都不留常駐的收合軌。
 * 開啟時焦點限制在面板內，按 Esc、點背景或關閉鈕可關閉，關閉後焦點回到觸發鈕。
 * 元件本身不讀寫 storage，紀錄的增刪由父層透過事件處理。
 */
const props = withDefaults(
  defineProps<{
    /** 要顯示的紀錄，最新的在最前面。 */
    history: Base64HistoryRecord[]
    /** 觸發鈕是否只顯示圖示與筆數（手機頂列空間有限時使用）。 */
    compact?: boolean
  }>(),
  {
    compact: false,
  },
)

const emit = defineEmits<{
  /** 使用者要求清空全部紀錄。 */
  clear: []
  /** 使用者要求刪除一筆紀錄。 */
  delete: [recordId: string]
  /** 使用者選了一筆紀錄要套用；發出後面板會關閉。 */
  load: [record: Base64HistoryRecord]
}>()

const isOpen = ref(false)
const isMobile = useIsMobileViewport()
const recordDateFormatter = new Intl.DateTimeFormat('zh-TW', {
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

/**
 * 把紀錄的 ISO 時間字串格式化成「月/日 時:分」。
 *
 * @param value ISO 8601 時間字串。
 */
function formatRecordDate(value: string) {
  return recordDateFormatter.format(new Date(value))
}

/** 取得紀錄的操作名稱（編碼或解碼）。 */
function getOperationLabel(record: Base64HistoryRecord) {
  return record.operation === 'encode' ? '編碼' : '解碼'
}

/** 取得紀錄的格式名稱（標準或 URL-safe）。 */
function getAlphabetLabel(record: Base64HistoryRecord) {
  return record.alphabet === 'url-safe' ? 'URL-safe' : '標準'
}

/**
 * 套用一筆紀錄並關閉面板，讓使用者直接看到套用後的結果。
 *
 * @param record 要套用的紀錄。
 */
function loadRecord(record: Base64HistoryRecord) {
  emit('load', record)
  isOpen.value = false
}
</script>

<template>
  <Sheet v-model:open="isOpen">
    <SheetTrigger as-child>
      <Button
        variant="ghost"
        :size="compact ? 'default' : 'lg'"
        :class="compact ? 'h-11 px-2.5' : 'px-3'"
        :aria-label="`轉換紀錄，共 ${props.history.length} 筆`"
      >
        <HistoryIcon aria-hidden="true" />
        <span v-if="!compact">紀錄</span>
        <Badge variant="secondary" class="bg-foreground/[0.07] tabular-nums" aria-hidden="true">{{ props.history.length }}</Badge>
      </Button>
    </SheetTrigger>

    <SheetContent
      :side="isMobile ? 'bottom' : 'right'"
      class="gap-0 overscroll-contain border-0 data-[side=bottom]:max-h-[80svh] data-[side=bottom]:rounded-t-2xl data-[side=bottom]:border-t-0 data-[side=bottom]:pb-[env(safe-area-inset-bottom,0px)] data-[side=right]:w-[min(24rem,calc(100vw-2rem))] data-[side=right]:rounded-l-2xl data-[side=right]:border-l-0 motion-reduce:animate-none! motion-reduce:transition-none"
    >
      <SheetHeader class="gap-1 p-5 pr-12 pb-3">
        <SheetTitle>轉換紀錄</SheetTitle>
        <SheetDescription>{{ props.history.length }} 筆，只保存在這台裝置。</SheetDescription>
      </SheetHeader>

      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3">
        <p v-if="props.history.length === 0" class="grid min-h-40 place-items-center px-4 text-center text-sm text-muted-foreground">
          還沒有紀錄。按「記錄本次」把目前的轉換存下來。
        </p>
        <ul v-else class="grid gap-1">
          <li v-for="record in props.history" :key="record.id" class="flex items-start gap-1">
            <Button
              variant="ghost"
              class="h-auto min-w-0 flex-1 justify-start px-3 py-2.5 text-left font-normal whitespace-normal"
              @click="loadRecord(record)"
            >
              <span class="grid min-w-0 flex-1 gap-1.5">
                <span class="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                  <span>{{ getOperationLabel(record) }}</span>
                  <span>{{ getAlphabetLabel(record) }}</span>
                  <span>{{ formatRecordDate(record.createdAt) }}</span>
                </span>
                <span class="grid min-w-0 gap-1 text-sm">
                  <span class="flex min-w-0 gap-2">
                    <span class="shrink-0 text-muted-foreground">輸入</span>
                    <span class="truncate font-mono">{{ record.input }}</span>
                  </span>
                  <span class="flex min-w-0 gap-2">
                    <span class="shrink-0 text-muted-foreground">輸出</span>
                    <span class="truncate font-mono">{{ record.output }}</span>
                  </span>
                </span>
              </span>
            </Button>
            <Button
              variant="ghost"
              size="icon-lg"
              class="mt-1 shrink-0 text-muted-foreground"
              aria-label="刪除這筆紀錄"
              title="刪除這筆紀錄"
              @click="emit('delete', record.id)"
            >
              <Trash2Icon aria-hidden="true" />
            </Button>
          </li>
        </ul>
      </div>

      <div v-if="props.history.length > 0" class="flex justify-end px-5 pt-1 pb-4">
        <Button
          variant="ghost"
          class="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/15"
          @click="emit('clear')"
        >
          <Trash2Icon aria-hidden="true" />
          清空全部紀錄
        </Button>
      </div>
    </SheetContent>
  </Sheet>
</template>
