<script setup lang="ts">
import {
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogRoot,
  AlertDialogTitle,
} from 'reka-ui'
import {
  ArrowDownIcon,
  LayersIcon,
  TriangleAlertIcon,
  XIcon,
} from '@lucide/vue'
import { Button } from '@/components/ui/button'
import type { PdfConversionRiskEstimate } from '@/utils/pdfImageConverter'

/**
 * PDF 轉圖片的轉換風險確認對話框。
 *
 * 轉換規模超過建議值時顯示預估數字與原因，讓使用者選擇降低 DPI、分批轉換或仍要繼續。
 * 元件本身不保存狀態：開關由 `open` 控制，所有選擇都以事件回報。
 * 實心主色按鈕給較安全的選項（可分批時是分批轉換，否則是降低 DPI）；
 * 「仍要繼續」以警示文字色呈現。
 */
const props = defineProps<{
  /** 是否允許接受風險直接轉換；超過瀏覽器 Canvas 上限時為 `false`。 */
  canContinue: boolean
  /** 是否還有更低的解析度可用。 */
  canReduceDpi: boolean
  /** 是否能自動分成較安全的批次。 */
  canSplit: boolean
  /** 這次轉換的規模預估；沒有資料時只顯示標題與按鈕。 */
  estimate: PdfConversionRiskEstimate | null
  /** 是否顯示對話框。 */
  open: boolean
}>()

const emit = defineEmits<{
  /** 接受風險並開始轉換。 */
  continue: []
  /** 關閉對話框並返回設定。 */
  dismiss: []
  /** 改用下一個較低的解析度。 */
  reduceDpi: []
  /** 分批轉換。 */
  split: []
}>()

/**
 * 對話框被 Esc 等方式關閉時通知父層。
 *
 * @param open reka-ui 回報的新開關狀態。
 */
function handleOpenChange(open: boolean) {
  if (!open && props.open) {
    emit('dismiss')
  }
}
</script>

<template>
  <AlertDialogRoot v-if="open" :open="open" @update:open="handleOpenChange">
    <AlertDialogPortal>
      <AlertDialogOverlay
        class="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none"
      />
      <AlertDialogContent
        class="fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100svh-2rem)] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 gap-5 overflow-y-auto overscroll-contain rounded-2xl bg-card p-5 text-card-foreground shadow-xl ring-1 ring-foreground/10 outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none sm:p-6"
      >
        <Button
          variant="ghost"
          size="icon-lg"
          class="absolute top-3 right-3"
          aria-label="關閉轉換風險提示"
          title="返回設定"
          @click="emit('dismiss')"
        >
          <XIcon aria-hidden="true" />
        </Button>

        <div class="flex items-start gap-3 pr-9">
          <span
            class="flex size-10 shrink-0 items-center justify-center rounded-full"
            :class="estimate?.exceedsCanvasLimit ? 'bg-destructive/10 text-destructive' : 'bg-accent text-accent-foreground'"
          >
            <TriangleAlertIcon class="size-5" aria-hidden="true" />
          </span>
          <div class="grid gap-1.5">
            <AlertDialogTitle class="text-lg font-semibold text-balance">
              {{ estimate?.exceedsCanvasLimit ? '目前設定超過瀏覽器上限' : '此次轉換規模較大' }}
            </AlertDialogTitle>
            <AlertDialogDescription class="text-sm leading-6 text-pretty text-muted-foreground">
              <template v-if="estimate?.exceedsCanvasLimit">
                至少一頁超過瀏覽器可建立的圖片容量，請降低 DPI 後再轉換。
              </template>
              <template v-else>
                可能造成瀏覽器卡頓、分頁重新載入或轉換結果遺失。是否仍要繼續？
              </template>
            </AlertDialogDescription>
          </div>
        </div>

        <template v-if="estimate">
          <dl class="grid grid-cols-3 gap-2 text-center">
            <div class="grid min-w-0 gap-1 rounded-lg bg-muted p-3">
              <dt class="text-xs text-muted-foreground">頁數</dt>
              <dd class="text-sm font-semibold tabular-nums">{{ estimate.pageCount }}</dd>
            </div>
            <div class="grid min-w-0 gap-1 rounded-lg bg-muted p-3">
              <dt class="text-xs text-muted-foreground">解析度</dt>
              <dd class="text-sm font-semibold tabular-nums">{{ estimate.dpi }} DPI</dd>
            </div>
            <div class="grid min-w-0 gap-1 rounded-lg bg-muted p-3">
              <dt class="text-xs text-muted-foreground">預估像素</dt>
              <dd class="text-sm font-semibold break-all tabular-nums">{{ estimate.totalPixels.toLocaleString('zh-TW') }}</dd>
            </div>
          </dl>

          <ul class="grid list-disc gap-2 pl-5 text-sm text-muted-foreground">
            <li v-if="estimate.exceedsPageCount">頁數超過建議的單批 20 頁。</li>
            <li v-if="estimate.exceedsBatchPixels">整批預估像素超過 100,000,000。</li>
            <li v-if="estimate.exceedsSinglePagePixels">至少一頁超過建議的單頁 34,000,000 像素。</li>
            <li v-if="estimate.exceedsCanvasLimit" class="font-medium text-destructive">
              至少一頁超過瀏覽器 Canvas 的已知技術上限，無法強制繼續。
            </li>
            <li v-if="canSplit" class="font-medium text-foreground">
              可自動分成 {{ estimate.suggestedBatches.length }} 批；每批完成後會釋放 PDF 資源再接續。
            </li>
          </ul>
        </template>

        <div class="grid gap-2 sm:grid-cols-3">
          <Button
            :variant="canSplit ? 'outline' : 'default'"
            size="lg"
            :disabled="!canReduceDpi"
            :title="canReduceDpi ? '使用下一個較低的解析度' : '目前已是最低解析度'"
            @click="emit('reduceDpi')"
          >
            <ArrowDownIcon aria-hidden="true" />
            降低 DPI
          </Button>
          <Button
            :variant="canSplit ? 'default' : 'outline'"
            size="lg"
            :disabled="!canSplit"
            :title="canSplit ? `依序執行 ${estimate?.suggestedBatches.length ?? 0} 個安全批次` : '目前無法分割成較安全的批次'"
            @click="emit('split')"
          >
            <LayersIcon aria-hidden="true" />
            分批轉換<span v-if="canSplit">（{{ estimate?.suggestedBatches.length }} 批）</span>
          </Button>
          <Button
            variant="ghost"
            size="lg"
            class="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/15"
            :disabled="!canContinue"
            :title="canContinue ? '接受風險並開始轉換' : '請先降低 DPI'"
            @click="emit('continue')"
          >
            <TriangleAlertIcon aria-hidden="true" />
            仍要繼續
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>
