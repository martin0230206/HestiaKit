<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  ArchiveIcon,
  CircleAlertIcon,
  DownloadIcon,
  FileTextIcon,
  ImagesIcon,
  LoaderCircleIcon,
  LockKeyholeIcon,
  UploadIcon,
  XIcon,
} from '@lucide/vue'
import RangeControl from '@/components/forms/RangeControl.vue'
import SegmentedControl from '@/components/forms/SegmentedControl.vue'
import ConversionRiskDialog from '@/components/pdf-image-converter/ConversionRiskDialog.vue'
import {
  ToolActionBar,
  ToolIsland,
  ToolPage,
  ToolStatus,
  ToolWell,
  toolWellClass,
  type ToolStatusTone,
} from '@/components/tool-page'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { usePdfImageConverter } from '@/composables/usePdfImageConverter'
import { formatPdfFileSize } from '@/utils/pdfImageConverter'

/**
 * PDF 轉圖片頁面。
 *
 * 尚未載入 PDF 時只顯示一張上傳島；PDF 載入後上傳區縮成一列檔案資訊，
 * 下方出現輸出設定島與結果島。主要動作（轉換，有結果後為下載）與狀態、進度
 * 集中在結果島頁尾的動作列，手機版面會移到底部浮動動作條。
 * 桌面（lg 以上）工作區鎖定在視窗高度內，設定與結果各自在島內捲動。
 */
const fileInput = ref<HTMLInputElement | null>(null)
const isDragging = ref(false)
let dragDepth = 0

const {
  activePageNumber,
  archiveState,
  canConvert,
  canContinueLargeConversion,
  canReduceDpi,
  canSplitLargeConversion,
  cancelConversion,
  clearFile,
  clearResults,
  conversionMessage,
  conversionState,
  conversionEstimate,
  conversionBatchIndex,
  conversionBatchTotal,
  continueLargeConversion,
  convert,
  documentMessage,
  documentState,
  dismissRiskConfirmation,
  downloadAll,
  downloadResult,
  dpi,
  dpiOptions,
  format,
  formatOptions,
  isBusy,
  isPreparingConversion,
  isRiskConfirmationOpen,
  jpegQuality,
  pageCount,
  pageRange,
  pageSelectionIssue,
  pageSelectionMode,
  pageSelectionOptions,
  password,
  progressCompleted,
  progressPercent,
  progressTotal,
  reduceConversionDpi,
  results,
  selectFile,
  selectedFile,
  selectedPageCount,
  splitLargeConversion,
  unlockDocument,
} = usePdfImageConverter()


/**
 * 是否顯示工作區（檔案列、輸出設定島與結果島）。
 *
 * 目前的檔案成功載入後開啟；換檔或移除檔案時關閉。
 * 取消轉換後再次轉換會重新載入同一份 PDF，這段期間工作區維持開啟，
 * 已完成的圖片才不會從畫面上消失。
 */
const isWorkspaceOpen = ref(false)

watch([selectedFile, documentState], ([file, state], [previousFile]) => {
  if (file !== previousFile) {
    isWorkspaceOpen.value = false
  }

  if (file && state === 'ready') {
    isWorkspaceOpen.value = true
  }
})

const isConverting = computed(() => conversionState.value === 'converting')
const hasResults = computed(() => results.value.length > 0)

/** 「全部下載」按鈕的文字：多張圖片時下載 ZIP，單張時直接下載圖片。 */
const downloadAllLabel = computed(() => {
  if (archiveState.value === 'preparing') {
    return '建立 ZIP…'
  }

  return results.value.length > 1 ? '下載 ZIP' : '下載圖片'
})

/**
 * 動作列左側顯示的狀態，依優先順序：
 * 轉換或 ZIP 失敗、轉換進度、計算規模、建立 ZIP、完成或取消的訊息、
 * 文件尚未就緒、頁碼範圍問題，最後是預計輸出的張數。
 */
const status = computed<{ tone: ToolStatusTone; text: string; stats?: string[] }>(() => {
  if ((conversionState.value === 'failed' || archiveState.value === 'failed') && conversionMessage.value) {
    return { tone: 'error', text: conversionMessage.value }
  }

  if (isConverting.value) {
    const batch = conversionBatchTotal.value > 1 ? `第 ${conversionBatchIndex.value} / ${conversionBatchTotal.value} 批` : ''

    return {
      tone: 'neutral',
      text: `正在轉換第 ${activePageNumber.value} 頁`,
      stats: [`${progressCompleted.value} / ${progressTotal.value} 頁`, batch, `${progressPercent.value}%`],
    }
  }

  if (isPreparingConversion.value) {
    return { tone: 'neutral', text: '正在計算轉換規模…' }
  }

  if (archiveState.value === 'preparing') {
    return { tone: 'neutral', text: '正在建立 ZIP…' }
  }

  if (conversionMessage.value && (conversionState.value === 'completed' || conversionState.value === 'cancelled')) {
    return {
      tone: conversionState.value === 'completed' ? 'success' : 'neutral',
      text: conversionMessage.value,
    }
  }

  if (documentState.value === 'loading') {
    return { tone: 'neutral', text: '正在讀取 PDF…' }
  }

  if (documentState.value === 'password-required') {
    return { tone: 'neutral', text: '請先輸入 PDF 開啟密碼' }
  }

  if (documentState.value !== 'ready') {
    return { tone: 'error', text: '無法讀取 PDF' }
  }

  if (pageSelectionIssue.value) {
    return { tone: 'error', text: pageSelectionIssue.value }
  }

  return { tone: 'neutral', text: `預計輸出 ${selectedPageCount.value} 張圖片` }
})

/** 開啟檔案選擇視窗；處理中不動作。 */
function openFilePicker() {
  if (!isBusy.value) {
    fileInput.value?.click()
  }
}

/**
 * 處理檔案選擇視窗選到的檔案，並清空 input 讓同一個檔案可以再次選取。
 *
 * @param event file input 的 change 事件。
 */
async function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]

  if (file) {
    await selectFile(file)
  }

  input.value = ''
}

/** 拖曳進入檔案區：以計數處理子元素造成的重複事件，處理中不顯示可放置狀態。 */
function handleDragEnter() {
  if (isBusy.value) return
  dragDepth += 1
  isDragging.value = true
}

/** 拖曳離開檔案區：完全離開後才取消可放置狀態。 */
function handleDragLeave() {
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) {
    isDragging.value = false
  }
}

/**
 * 處理放到檔案區的檔案；處理中忽略。
 *
 * @param event drop 事件，只取第一個檔案。
 */
async function handleDrop(event: DragEvent) {
  dragDepth = 0
  isDragging.value = false
  const file = event.dataTransfer?.files[0]

  if (file && !isBusy.value) {
    await selectFile(file)
  }
}
</script>

<template>
  <ToolPage title="PDF 轉圖片" description="把 PDF 的每一頁轉成 PNG 或 JPG 圖片" :lock-height="isWorkspaceOpen">
    <ConversionRiskDialog
      :open="isRiskConfirmationOpen"
      :estimate="conversionEstimate"
      :can-continue="canContinueLargeConversion"
      :can-reduce-dpi="canReduceDpi"
      :can-split="canSplitLargeConversion"
      @continue="continueLargeConversion"
      @dismiss="dismissRiskConfirmation"
      @reduce-dpi="reduceConversionDpi"
      @split="splitLargeConversion"
    />

    <div class="flex min-w-0 flex-col gap-4" :class="isWorkspaceOpen ? 'lg:min-h-0 lg:flex-1' : ''">
      <ToolIsland aria-label="PDF 檔案" class="shrink-0">
        <input
          ref="fileInput"
          class="sr-only"
          type="file"
          accept=".pdf,application/pdf"
          aria-label="選擇 PDF 檔案"
          tabindex="-1"
          @change="handleFileChange"
        />

        <div
          v-if="isWorkspaceOpen && selectedFile"
          class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg transition-shadow duration-150 motion-reduce:transition-none"
          :class="isDragging ? 'ring-2 ring-primary ring-offset-4 ring-offset-card' : ''"
          @dragenter.prevent="handleDragEnter"
          @dragover.prevent
          @dragleave.prevent="handleDragLeave"
          @drop.prevent="handleDrop"
        >
          <span class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <LoaderCircleIcon
              v-if="documentState === 'loading'"
              class="size-5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            <FileTextIcon v-else class="size-5" aria-hidden="true" />
          </span>
          <div class="min-w-0 flex-1 basis-40">
            <p class="truncate text-sm font-medium" :title="selectedFile.name" translate="no">{{ selectedFile.name }}</p>
            <p class="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
              <span v-if="pageCount">{{ pageCount }} 頁</span>
              <span v-else-if="documentState === 'loading'">讀取中…</span>
              <span>{{ formatPdfFileSize(selectedFile.size) }}</span>
            </p>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <Button variant="outline" size="lg" class="px-3" :disabled="isBusy" @click="openFilePicker">更換</Button>
            <Button variant="ghost" size="lg" :disabled="isBusy" @click="clearFile">移除</Button>
          </div>
        </div>

        <template v-else>
          <button
            type="button"
            class="grid min-h-64 w-full place-items-center rounded-xl border-2 border-dashed p-6 text-center transition-colors duration-150 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none lg:min-h-80"
            :class="[
              isDragging ? 'border-primary bg-accent' : 'border-foreground/15 bg-muted hover:border-primary/60',
              isBusy ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
            ]"
            :disabled="isBusy"
            aria-describedby="pdf-image-upload-help"
            @click="openFilePicker"
            @dragenter.prevent="handleDragEnter"
            @dragover.prevent
            @dragleave.prevent="handleDragLeave"
            @drop.prevent="handleDrop"
          >
            <span class="grid justify-items-center gap-3">
              <span class="flex size-12 items-center justify-center rounded-full bg-card text-accent-foreground">
                <LoaderCircleIcon
                  v-if="documentState === 'loading'"
                  class="size-5 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <UploadIcon v-else class="size-5" aria-hidden="true" />
              </span>
              <span class="grid gap-1">
                <span class="text-base font-medium text-balance text-card-foreground">
                  {{ documentState === 'loading' ? '正在讀取 PDF…' : '拖曳 PDF 到這裡，或點一下選擇檔案' }}
                </span>
                <span id="pdf-image-upload-help" class="text-sm text-pretty text-muted-foreground">
                  單一 PDF，上限 100&nbsp;MB。檔案只在這個瀏覽器內處理，不會上傳。
                </span>
              </span>
            </span>
          </button>

          <div v-if="selectedFile" class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p class="min-w-0 flex-1 basis-40 truncate text-sm" :title="selectedFile.name">
              <span class="text-muted-foreground">已選擇</span>
              {{ selectedFile.name }}
              <span class="text-xs text-muted-foreground tabular-nums">{{ formatPdfFileSize(selectedFile.size) }}</span>
            </p>
            <Button variant="ghost" size="lg" :disabled="isBusy" @click="clearFile">移除</Button>
          </div>
        </template>

        <ToolWell
          v-if="documentState === 'password-required'"
          as="form"
          class="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
          @submit.prevent="unlockDocument"
        >
          <div class="grid gap-2">
            <label class="text-sm font-medium" for="pdf-image-password">PDF 開啟密碼</label>
            <Input
              id="pdf-image-password"
              v-model="password"
              :class="[toolWellClass(), 'h-9 bg-card dark:bg-card']"
              name="pdf-password"
              type="password"
              autocomplete="off"
              aria-describedby="pdf-image-password-message"
            />
          </div>
          <Button type="submit" size="lg" class="px-4" :variant="isWorkspaceOpen ? 'outline' : 'default'" :disabled="!password">
            <LockKeyholeIcon aria-hidden="true" />
            開啟 PDF
          </Button>
          <p
            id="pdf-image-password-message"
            class="text-sm text-muted-foreground empty:hidden sm:col-span-2"
            role="status"
            aria-live="polite"
          >{{ documentMessage }}</p>
        </ToolWell>

        <Alert v-if="documentState === 'failed' && documentMessage" variant="destructive">
          <CircleAlertIcon aria-hidden="true" />
          <AlertTitle>無法讀取 PDF</AlertTitle>
          <AlertDescription>{{ documentMessage }}</AlertDescription>
        </Alert>
      </ToolIsland>

      <div
        v-if="isWorkspaceOpen"
        class="grid min-w-0 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[24rem_minmax(0,1fr)]"
      >
        <ToolIsland title="輸出設定" class="lg:min-h-0">
          <div class="-m-1 grid content-start gap-5 p-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:[scrollbar-width:thin]">
            <SegmentedControl v-model="format" label="圖片格式" :options="formatOptions" :disabled="isBusy" fit />

            <RangeControl
              v-if="format === 'jpeg'"
              v-model="jpegQuality"
              label="JPG 品質"
              :min="50"
              :max="100"
              :disabled="isBusy"
              suffix="%"
            />

            <div class="grid gap-2">
              <SegmentedControl v-model="dpi" label="輸出解析度" :options="dpiOptions" :disabled="isBusy" fit />
              <p class="text-xs text-pretty text-muted-foreground">解析度越高，圖片越大，也會使用更多記憶體。</p>
            </div>

            <div class="grid gap-3">
              <SegmentedControl
                v-model="pageSelectionMode"
                label="頁面"
                :options="pageSelectionOptions"
                :disabled="isBusy"
                fit
              />

              <div v-if="pageSelectionMode === 'range'" class="grid gap-2">
                <label for="pdf-page-range" class="text-sm font-medium">頁碼範圍</label>
                <Input
                  id="pdf-page-range"
                  v-model="pageRange"
                  :class="[toolWellClass(), 'h-9']"
                  name="pdf-page-range"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="例如 1-3, 5…"
                  :aria-invalid="Boolean(pageSelectionIssue)"
                  aria-describedby="pdf-page-range-help"
                  :disabled="documentState !== 'ready' || isBusy"
                />
                <p
                  id="pdf-page-range-help"
                  class="text-xs"
                  :class="pageSelectionIssue ? 'text-destructive' : 'text-muted-foreground'"
                >
                  {{ pageSelectionIssue || '可使用逗號與連續範圍。' }}
                </p>
              </div>
            </div>
          </div>
        </ToolIsland>

        <ToolIsland variant="result" title="轉換結果" class="lg:min-h-0">
          <template #actions>
            <Badge
              v-if="hasResults"
              variant="secondary"
              class="mr-1 bg-foreground/[0.07] tabular-nums"
              :aria-label="`共 ${results.length} 張圖片`"
            >
              {{ results.length }}
            </Badge>
            <Button variant="ghost" :disabled="!hasResults || isConverting" @click="clearResults">清除結果</Button>
          </template>

          <ToolWell
            v-if="!hasResults"
            class="grid min-h-40 flex-1 place-items-center p-6 text-center text-sm text-pretty text-muted-foreground"
          >
            {{ isConverting ? '正在轉換，完成的圖片會陸續顯示在這裡。' : '按「轉換」後，圖片會顯示在這裡。' }}
          </ToolWell>

          <ul
            v-else
            class="-m-1 grid grid-cols-2 content-start gap-3 p-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:[scrollbar-width:thin] 2xl:grid-cols-3"
            aria-label="轉換完成的圖片"
          >
            <li
              v-for="result in results"
              :key="result.pageNumber"
              class="min-w-0 [contain-intrinsic-size:auto_16rem] [content-visibility:auto]"
            >
              <ToolWell class="grid gap-2 p-2">
                <div class="relative aspect-4/3">
                  <img
                    :src="result.url"
                    :alt="`PDF 第 ${result.pageNumber} 頁轉換結果`"
                    :width="result.width"
                    :height="result.height"
                    class="absolute inset-0 size-full object-contain"
                    loading="lazy"
                  />
                </div>
                <div class="flex min-w-0 items-center gap-1 pl-1">
                  <div class="min-w-0 flex-1" :title="result.filename">
                    <p class="text-sm font-medium tabular-nums">第 {{ result.pageNumber }} 頁</p>
                    <p class="flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
                      <span>{{ result.width.toLocaleString('zh-TW') }} × {{ result.height.toLocaleString('zh-TW') }}</span>
                      <span>{{ formatPdfFileSize(result.blob.size) }}</span>
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    class="shrink-0"
                    :aria-label="`下載第 ${result.pageNumber} 頁`"
                    :title="`下載 ${result.filename}`"
                    @click="downloadResult(result)"
                  >
                    <DownloadIcon aria-hidden="true" />
                  </Button>
                </div>
              </ToolWell>
            </li>
          </ul>

          <template #footer>
            <ToolActionBar>
              <div class="grid min-w-0 gap-1.5">
                <ToolStatus :tone="status.tone" :text="status.text" :stats="status.stats" />
                <div
                  v-if="isConverting"
                  class="h-1 overflow-hidden rounded-full bg-foreground/10"
                  role="progressbar"
                  aria-label="轉換進度"
                  :aria-valuenow="progressPercent"
                  aria-valuemin="0"
                  aria-valuemax="100"
                >
                  <div
                    class="h-full rounded-full bg-primary transition-[width] duration-200 motion-reduce:transition-none"
                    :style="{ width: `${progressPercent}%` }"
                  ></div>
                </div>
              </div>

              <template #actions="{ compact }">
                <Button v-if="isConverting" variant="outline" size="lg" class="px-3" @click="cancelConversion">
                  <XIcon aria-hidden="true" />
                  取消
                </Button>

                <template v-if="hasResults">
                  <Button
                    v-if="!isConverting"
                    variant="outline"
                    :size="compact ? 'icon-lg' : 'lg'"
                    :class="compact ? '' : 'px-3'"
                    :disabled="!canConvert"
                    :aria-label="compact ? `轉換 ${selectedPageCount} 頁` : undefined"
                    @click="convert"
                  >
                    <LoaderCircleIcon
                      v-if="isPreparingConversion"
                      class="animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    <ImagesIcon v-else aria-hidden="true" />
                    <span v-if="!compact">轉換 {{ selectedPageCount }} 頁</span>
                  </Button>
                  <Button size="lg" class="px-4" :disabled="archiveState === 'preparing'" @click="downloadAll">
                    <LoaderCircleIcon
                      v-if="archiveState === 'preparing'"
                      class="animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    <ArchiveIcon v-else-if="results.length > 1" aria-hidden="true" />
                    <DownloadIcon v-else aria-hidden="true" />
                    {{ downloadAllLabel }}
                  </Button>
                </template>

                <Button v-else size="lg" class="px-4" :disabled="!canConvert" @click="convert">
                  <LoaderCircleIcon
                    v-if="isPreparingConversion || isConverting"
                    class="animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  <ImagesIcon v-else aria-hidden="true" />
                  {{ isConverting ? '轉換中…' : isPreparingConversion ? '計算中…' : `轉換 ${selectedPageCount} 頁` }}
                </Button>
              </template>
            </ToolActionBar>
          </template>
        </ToolIsland>
      </div>
    </div>
  </ToolPage>
</template>
