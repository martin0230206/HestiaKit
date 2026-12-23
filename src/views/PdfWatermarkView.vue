<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import {
  CircleAlertIcon,
  DownloadIcon,
  FileOutputIcon,
  FileTextIcon,
  ImageIcon,
  LoaderCircleIcon,
  LockKeyholeIcon,
  RotateCcwIcon,
  TriangleAlertIcon,
  UploadIcon,
  XIcon,
} from '@lucide/vue'
import RangeControl from '@/components/forms/RangeControl.vue'
import SegmentedControl from '@/components/forms/SegmentedControl.vue'
import WatermarkPreview from '@/components/pdf-watermark/WatermarkPreview.vue'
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
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { usePdfWatermark } from '@/composables/usePdfWatermark'
import { formatPdfFileSize } from '@/utils/pdfImageConverter'
import {
  PDF_WATERMARK_TEXT_MAX_CHARACTERS,
  PDF_WATERMARK_TEXT_MAX_LINES,
} from '@/utils/pdfWatermark'

/**
 * PDF 增加浮水印頁面。
 *
 * 尚未載入 PDF 時只顯示一張上傳島；PDF 載入後上傳區縮成一列檔案資訊，
 * 下方左邊是可捲動的設定島，右邊是預覽島。狀態、進度與主要動作
 * （產生 PDF，完成後為下載）集中在預覽島頁尾的動作列，手機版面會移到底部浮動動作條。
 * 桌面（lg 以上）工作區鎖定在視窗高度內；lg 以下預覽在上、設定在下。
 */
const fileInput = ref<HTMLInputElement | null>(null)
const watermarkImageInput = ref<HTMLInputElement | null>(null)
const downloadLink = ref<HTMLAnchorElement | null>(null)
const isDragging = ref(false)
let dragDepth = 0

const {
  cancelGeneration,
  canGenerate,
  clearFile,
  clearWatermarkImage,
  documentMessage,
  documentState,
  digitalSignatureState,
  generate,
  generationMessage,
  generationStage,
  generationState,
  hasDigitalSignatures,
  horizontalSpacingPercent,
  layout,
  opacityPercent,
  pageCount,
  pageRange,
  pageSelectionIssue,
  pageSelectionMode,
  previewAspectRatio,
  previewBaseUrl,
  previewMessage,
  previewPageNumber,
  previewState,
  progressCompleted,
  progressPercent,
  progressTotal,
  resetSettings,
  result,
  resultIsStale,
  rotation,
  selectWatermarkImage,
  setPreviewPage,
  selectedPageCount,
  selectedPages,
  selectFile,
  selectedFile,
  settingsIssue,
  sizePercent,
  verticalSpacingPercent,
  watermarkColor,
  watermarkImageDimensions,
  watermarkImageFile,
  watermarkImageMessage,
  watermarkImageUrl,
  watermarkKind,
  watermarkText,
  watermarkTextCharacterCount,
  watermarkTextIssue,
  watermarkTextLineCount,
} = usePdfWatermark()

const watermarkKindOptions: Array<{ label: string; value: 'text' | 'image' }> = [
  { label: '文字', value: 'text' },
  { label: 'PNG／JPEG 圖片', value: 'image' },
]
const layoutOptions: Array<{ label: string; value: 'center' | 'tile' }> = [
  { label: '置中', value: 'center' },
  { label: '平鋪', value: 'tile' },
]
const pageSelectionOptions: Array<{ label: string; value: 'all' | 'range' }> = [
  { label: '全部頁面', value: 'all' },
  { label: '指定頁碼', value: 'range' },
]

/** 窄版面時預覽島要搬進去的掛點 id。 */
const mobilePreviewSlotId = useId()
/** 是否為設定與預覽左右並排的寬版面（lg 以上）；窄版面時預覽島搬到設定之前。 */
const isWideLayout = useMediaQuery('(min-width: 1024px)')

const isBusy = computed(
  () => documentState.value === 'loading' || generationState.value === 'running',
)
const settingsDisabled = computed(
  () => documentState.value !== 'ready' || generationState.value === 'running',
)
const isPreviewPageSelected = computed(() =>
  selectedPages.value.includes(previewPageNumber.value),
)
/** PDF 已成功載入，可以顯示設定與預覽。 */
const isWorkspaceOpen = computed(() => documentState.value === 'ready')
const isGenerating = computed(() => generationState.value === 'running')
/** 有一份與目前設定相符、可以直接下載的結果。 */
const hasFreshResult = computed(() => result.value !== null && !resultIsStale.value)
const generationStageLabel = computed(() => {
  switch (generationStage.value) {
    case 'preparing':
      return '正在準備 PDF 與浮水印資料…'
    case 'applying':
      return '正在加入浮水印…'
    case 'saving':
      return '正在建立輸出 PDF…'
    default:
      return '正在處理 PDF…'
  }
})

/**
 * 動作列左側顯示的狀態，依優先順序：
 * 產生進度、頁碼或設定問題、產生失敗、已有結果（是否仍符合目前設定）、已取消、
 * 檢查簽章中、尚缺浮水印內容，最後是預計處理的頁數。
 */
const status = computed<{ tone: ToolStatusTone; text: string; stats?: string[] }>(() => {
  if (isGenerating.value) {
    return {
      tone: 'neutral',
      text: generationStageLabel.value,
      stats: [`${progressCompleted.value} / ${progressTotal.value} 頁`, `${progressPercent.value}%`],
    }
  }

  if (pageSelectionIssue.value) {
    return { tone: 'error', text: pageSelectionIssue.value }
  }

  if (settingsIssue.value) {
    return { tone: 'error', text: settingsIssue.value }
  }

  if (generationState.value === 'failed') {
    return { tone: 'error', text: generationMessage.value || '處理 PDF 時發生錯誤，請稍後再試。' }
  }

  if (result.value) {
    return resultIsStale.value
      ? { tone: 'neutral', text: '設定已變更，目前的下載檔是上一組設定' }
      : {
          tone: 'success',
          text: generationMessage.value || '已完成 PDF 浮水印。',
          stats: [formatPdfFileSize(result.value.blob.size), '原始檔未被覆寫'],
        }
  }

  if (generationState.value === 'cancelled') {
    return { tone: 'neutral', text: generationMessage.value || '已取消產生 PDF。' }
  }

  if (digitalSignatureState.value === 'checking') {
    return { tone: 'neutral', text: '正在檢查簽章…' }
  }

  if (!canGenerate.value) {
    return {
      tone: 'neutral',
      text: watermarkKind.value === 'text' ? '輸入浮水印文字後即可產生' : '選擇浮水印圖片後即可產生',
    }
  }

  return { tone: 'neutral', text: `預計處理 ${selectedPageCount.value.toLocaleString('zh-TW')} 頁，輸出 1 份 PDF` }
})

// 產生完成後把焦點移到下載連結，鍵盤與輔助科技使用者可以直接下載。
watch(generationState, async (state) => {
  if (state === 'completed' && result.value) {
    await nextTick()
    downloadLink.value?.focus()
  }
})

/** 開啟 PDF 檔案選擇視窗；處理中不動作。 */
function openFilePicker() {
  if (!isBusy.value) {
    fileInput.value?.click()
  }
}

/**
 * 處理檔案選擇視窗選到的 PDF，並清空 input 讓同一個檔案可以再次選取。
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
 * 處理放到檔案區的 PDF；處理中忽略。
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

/** 開啟浮水印圖片選擇視窗；設定停用時不動作。 */
function openWatermarkImagePicker() {
  if (!settingsDisabled.value) {
    watermarkImageInput.value?.click()
  }
}

/**
 * 處理選到的浮水印圖片，並清空 input 讓同一個檔案可以再次選取。
 *
 * @param event file input 的 change 事件。
 */
async function handleWatermarkImageChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]

  if (file) {
    await selectWatermarkImage(file)
  }

  input.value = ''
}

/** 移除浮水印圖片並清空圖片 input。 */
function removeWatermarkImage() {
  clearWatermarkImage()
  if (watermarkImageInput.value) {
    watermarkImageInput.value.value = ''
  }
}
</script>

<template>
  <ToolPage
    title="PDF 增加浮水印"
    description="為 PDF 加上文字或圖片浮水印，匯出成新的 PDF"
    :lock-height="isWorkspaceOpen"
  >
    <div class="flex min-w-0 flex-col gap-4" :class="isWorkspaceOpen ? 'lg:min-h-0 lg:flex-1' : ''">
      <ToolIsland aria-label="PDF 檔案" class="shrink-0">
        <input
          ref="fileInput"
          class="sr-only"
          type="file"
          accept=".pdf,application/pdf"
          aria-label="選擇要加入浮水印的 PDF"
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
            <FileTextIcon class="size-5" aria-hidden="true" />
          </span>
          <div class="min-w-0 flex-1 basis-40">
            <p class="truncate text-sm font-medium" :title="selectedFile.name" translate="no">{{ selectedFile.name }}</p>
            <p class="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
              <span>{{ pageCount }} 頁</span>
              <span>{{ formatPdfFileSize(selectedFile.size) }}</span>
            </p>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <Button type="button" variant="outline" size="lg" class="px-3" :disabled="isBusy" @click="openFilePicker">
              更換
            </Button>
            <Button type="button" variant="ghost" size="lg" :disabled="isBusy" @click="clearFile">移除</Button>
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
            aria-describedby="pdf-watermark-upload-help"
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
                  <template v-if="documentState === 'loading'">
                    {{ digitalSignatureState === 'checking' ? '正在檢查簽章…' : '正在讀取 PDF…' }}
                  </template>
                  <template v-else>拖曳 PDF 到這裡，或點一下選擇檔案</template>
                </span>
                <span id="pdf-watermark-upload-help" class="text-sm text-pretty text-muted-foreground">
                  單一未加密的 PDF，上限 50&nbsp;MB。檔案只在這個瀏覽器內處理，不會上傳。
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
            <Button type="button" variant="ghost" size="lg" :disabled="isBusy" @click="clearFile">移除</Button>
          </div>
        </template>

        <Alert v-if="documentState === 'unsupported-protected'" variant="destructive">
          <LockKeyholeIcon aria-hidden="true" />
          <AlertTitle>目前不支援加密 PDF</AlertTitle>
          <AlertDescription>
            {{ documentMessage || '這份 PDF 需要密碼或受到加密保護。' }} 請改用未加密的副本。
          </AlertDescription>
        </Alert>

        <Alert v-else-if="documentState === 'failed' && documentMessage" variant="destructive">
          <CircleAlertIcon aria-hidden="true" />
          <AlertTitle>無法讀取 PDF</AlertTitle>
          <AlertDescription>{{ documentMessage }}</AlertDescription>
        </Alert>

        <Alert v-if="hasDigitalSignatures" variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertTitle>這份 PDF 含有數位簽章</AlertTitle>
          <AlertDescription>
            加入浮水印會修改文件；原有簽章可能失效或顯示文件已變更。本工具不保證保留任何簽章或認證狀態。
          </AlertDescription>
        </Alert>

        <Alert v-else-if="digitalSignatureState === 'possible'" variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertTitle>這份 PDF 可能含有數位簽章</AlertTitle>
          <AlertDescription>
            偵測到 ByteRange 或 DocMDP 簽章標記，但無法確認完整簽章欄位。加入浮水印後，原有簽章可能失效或顯示文件已變更。
          </AlertDescription>
        </Alert>

        <Alert v-else-if="digitalSignatureState === 'unknown'" variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertTitle>無法確認這份 PDF 的簽章狀態</AlertTitle>
          <AlertDescription>
            簽章欄位掃描失敗；若文件原本有數位簽章，加入浮水印後可能失效或顯示文件已變更。請將輸出視為新的副本並再次確認。
          </AlertDescription>
        </Alert>
      </ToolIsland>

      <div
        v-if="isWorkspaceOpen"
        class="grid min-w-0 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[24rem_minmax(0,1fr)]"
      >
        <!-- 窄版面（lg 以下）預覽島會搬到這個掛點，排在設定之前，讓 DOM 與焦點順序等於視覺順序。 -->
        <div :id="mobilePreviewSlotId" class="contents"></div>

        <ToolIsland title="浮水印設定" class="lg:min-h-0">
          <template #actions>
            <Button type="button" variant="ghost" :disabled="isGenerating" @click="resetSettings">
              <RotateCcwIcon aria-hidden="true" />
              重置
            </Button>
          </template>

          <div class="-m-1 p-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:[scrollbar-width:thin]">
            <fieldset class="grid min-w-0 gap-5" :disabled="settingsDisabled">
              <legend class="sr-only">PDF 浮水印設定</legend>

              <SegmentedControl
                v-model="watermarkKind"
                label="浮水印類型"
                :options="watermarkKindOptions"
                :disabled="settingsDisabled"
                fit
              />

              <div v-if="watermarkKind === 'text'" class="grid gap-4">
                <div class="grid gap-2">
                  <label class="text-sm font-medium" for="pdf-watermark-text">浮水印文字</label>
                  <Textarea
                    id="pdf-watermark-text"
                    v-model="watermarkText"
                    rows="3"
                    :class="[toolWellClass(), 'min-h-24 resize-y p-3 leading-relaxed']"
                    name="pdf-watermark-text"
                    autocomplete="off"
                    placeholder="例如：機密文件&#10;僅供內部使用&#10;2026-07-15…"
                    :disabled="settingsDisabled"
                    :aria-invalid="watermarkTextIssue ? 'true' : undefined"
                    aria-describedby="pdf-watermark-text-help pdf-watermark-text-count"
                  />
                  <p
                    class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground"
                  >
                    <span id="pdf-watermark-text-help" :class="watermarkTextIssue ? 'text-destructive' : ''">
                      <template v-if="watermarkTextIssue">{{ watermarkTextIssue }}</template>
                      <template v-else>
                        最多 {{ PDF_WATERMARK_TEXT_MAX_LINES }} 行、共 {{ PDF_WATERMARK_TEXT_MAX_CHARACTERS }} 個字元，每行置中。
                      </template>
                    </span>
                    <output
                      id="pdf-watermark-text-count"
                      for="pdf-watermark-text"
                      class="tabular-nums"
                      :class="watermarkTextIssue ? 'text-destructive' : ''"
                    >
                      <span class="mr-3">{{ watermarkTextCharacterCount }} / {{ PDF_WATERMARK_TEXT_MAX_CHARACTERS }} 字</span>
                      <span>{{ watermarkTextLineCount }} / {{ PDF_WATERMARK_TEXT_MAX_LINES }} 行</span>
                    </output>
                  </p>
                </div>

                <div class="flex items-center justify-between gap-3">
                  <label class="text-sm font-medium" for="pdf-watermark-color">文字顏色</label>
                  <div class="flex items-center gap-3">
                    <output for="pdf-watermark-color" class="text-sm text-muted-foreground tabular-nums" translate="no">
                      {{ watermarkColor }}
                    </output>
                    <Input
                      id="pdf-watermark-color"
                      v-model="watermarkColor"
                      type="color"
                      name="pdf-watermark-color"
                      :class="[toolWellClass(), 'h-9 w-14 shrink-0 cursor-pointer p-1']"
                      :disabled="settingsDisabled"
                    />
                  </div>
                </div>
              </div>

              <div v-else class="grid gap-2">
                <div class="flex items-center justify-between gap-3">
                  <span id="pdf-watermark-image-label" class="text-sm font-medium">浮水印圖片</span>
                  <span class="text-xs text-muted-foreground">PNG 或 JPEG，最多 10&nbsp;MB</span>
                </div>
                <input
                  ref="watermarkImageInput"
                  class="sr-only"
                  type="file"
                  accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                  :disabled="settingsDisabled"
                  aria-label="選擇 PNG 或 JPEG 浮水印圖片"
                  tabindex="-1"
                  @change="handleWatermarkImageChange"
                />

                <ToolWell v-if="watermarkImageFile && watermarkImageUrl" class="flex min-w-0 items-center gap-3 p-2">
                  <span class="grid size-12 shrink-0 place-items-center overflow-hidden rounded-md bg-white p-1">
                    <img
                      :src="watermarkImageUrl"
                      alt="所選浮水印圖片"
                      :width="watermarkImageDimensions?.width"
                      :height="watermarkImageDimensions?.height"
                      class="max-h-full w-auto max-w-full object-contain"
                    />
                  </span>
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-medium" :title="watermarkImageFile.name">
                      {{ watermarkImageFile.name }}
                    </p>
                    <p class="mt-0.5 truncate text-xs text-muted-foreground tabular-nums">
                      <span class="mr-3">{{ formatPdfFileSize(watermarkImageFile.size) }}</span>
                      <template v-if="watermarkImageDimensions">
                        {{ watermarkImageDimensions.width.toLocaleString('zh-TW') }} ×
                        {{ watermarkImageDimensions.height.toLocaleString('zh-TW') }} px
                      </template>
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-lg"
                    class="shrink-0"
                    :disabled="settingsDisabled"
                    aria-label="移除浮水印圖片"
                    title="移除圖片"
                    @click="removeWatermarkImage"
                  >
                    <XIcon aria-hidden="true" />
                  </Button>
                </ToolWell>

                <button
                  v-else
                  type="button"
                  class="flex min-h-20 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-foreground/15 bg-muted px-4 text-sm font-medium transition-colors duration-150 hover:border-primary/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
                  :disabled="settingsDisabled"
                  @click="openWatermarkImagePicker"
                >
                  <ImageIcon class="size-4" aria-hidden="true" />
                  選擇 PNG 或 JPEG 圖片
                </button>

                <p v-if="watermarkImageMessage" class="text-xs text-destructive" role="alert">
                  {{ watermarkImageMessage }}
                </p>
              </div>

              <SegmentedControl
                v-model="layout"
                label="排列方式"
                :options="layoutOptions"
                :disabled="settingsDisabled"
                fit
              />

              <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-1">
                <RangeControl
                  v-model="opacityPercent"
                  label="透明度"
                  :min="5"
                  :max="100"
                  suffix="%"
                  :disabled="settingsDisabled"
                />
                <RangeControl
                  v-model="sizePercent"
                  label="尺寸"
                  :min="5"
                  :max="100"
                  suffix="%"
                  :disabled="settingsDisabled"
                />
                <RangeControl
                  v-model="rotation"
                  label="旋轉角度"
                  :min="-180"
                  :max="180"
                  suffix="°"
                  :disabled="settingsDisabled"
                />
                <RangeControl
                  v-if="layout === 'tile'"
                  v-model="horizontalSpacingPercent"
                  label="水平間距"
                  :min="0"
                  :max="100"
                  suffix="%"
                  :disabled="settingsDisabled"
                />
                <RangeControl
                  v-if="layout === 'tile'"
                  v-model="verticalSpacingPercent"
                  label="垂直間距"
                  :min="0"
                  :max="100"
                  suffix="%"
                  :disabled="settingsDisabled"
                />
              </div>

              <div class="grid gap-3">
                <SegmentedControl
                  v-model="pageSelectionMode"
                  label="套用頁面"
                  :options="pageSelectionOptions"
                  :disabled="settingsDisabled"
                  fit
                />

                <div v-if="pageSelectionMode === 'range'" class="grid gap-2">
                  <label for="pdf-watermark-page-range" class="text-sm font-medium">頁碼範圍</label>
                  <Input
                    id="pdf-watermark-page-range"
                    v-model="pageRange"
                    :class="[toolWellClass(), 'h-9']"
                    name="pdf-watermark-page-range"
                    autocomplete="off"
                    spellcheck="false"
                    placeholder="例如 1-3, 5…"
                    :disabled="settingsDisabled"
                    :aria-invalid="Boolean(pageSelectionIssue)"
                    aria-describedby="pdf-watermark-page-range-help"
                  />
                  <p
                    id="pdf-watermark-page-range-help"
                    class="text-xs"
                    :class="pageSelectionIssue ? 'text-destructive' : 'text-muted-foreground'"
                    :role="pageSelectionIssue ? 'alert' : undefined"
                  >
                    {{ pageSelectionIssue || '可使用逗號與連續範圍，例如 1-3, 5。' }}
                  </p>
                </div>
              </div>
            </fieldset>
          </div>
        </ToolIsland>

        <Teleport defer :to="`#${mobilePreviewSlotId}`" :disabled="isWideLayout">
        <WatermarkPreview
          class="lg:min-h-0"
          :horizontal-spacing-percent="horizontalSpacingPercent"
          :is-preview-page-selected="isPreviewPageSelected"
          :layout="layout"
          :opacity-percent="opacityPercent"
          :page-count="pageCount"
          :preview-aspect-ratio="previewAspectRatio"
          :preview-base-url="previewBaseUrl"
          :preview-message="previewMessage"
          :preview-page-number="previewPageNumber"
          :preview-state="previewState"
          :rotation="rotation"
          :size-percent="sizePercent"
          :vertical-spacing-percent="verticalSpacingPercent"
          :watermark-color="watermarkColor"
          :watermark-image-url="watermarkImageUrl"
          :watermark-kind="watermarkKind"
          :watermark-text="watermarkText"
          @page-change="setPreviewPage"
        >
          <template #footer>
            <ToolActionBar>
              <div class="grid min-w-0 gap-1.5">
                <ToolStatus :tone="status.tone" :text="status.text" :stats="status.stats" />
                <div
                  v-if="isGenerating"
                  class="h-1 overflow-hidden rounded-full bg-foreground/10"
                  role="progressbar"
                  aria-label="產生 PDF 的進度"
                  :aria-valuenow="progressPercent"
                  aria-valuemin="0"
                  aria-valuemax="100"
                  :aria-valuetext="`${generationStageLabel} ${progressCompleted} / ${progressTotal} 頁`"
                >
                  <div
                    class="h-full rounded-full bg-primary transition-[width] duration-200 motion-reduce:transition-none"
                    :style="{ width: `${progressPercent}%` }"
                  ></div>
                </div>
              </div>

              <template #actions="{ compact }">
                <template v-if="isGenerating">
                  <Button type="button" variant="outline" size="lg" class="px-3" @click="cancelGeneration">
                    <XIcon aria-hidden="true" />
                    取消
                  </Button>
                  <Button type="button" size="lg" class="px-4" disabled>
                    <LoaderCircleIcon class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    產生中…
                  </Button>
                </template>

                <Button v-else-if="hasFreshResult && result" as-child size="lg" class="px-4">
                  <a ref="downloadLink" :href="result.url" :download="result.filename" :title="result.filename">
                    <DownloadIcon aria-hidden="true" />
                    下載 PDF
                  </a>
                </Button>

                <template v-else>
                  <Button
                    v-if="result"
                    as-child
                    variant="outline"
                    :size="compact ? 'icon-lg' : 'lg'"
                    :class="compact ? '' : 'px-3'"
                  >
                    <a
                      :href="result.url"
                      :download="result.filename"
                      :title="result.filename"
                      :aria-label="compact ? '下載上一版 PDF' : undefined"
                    >
                      <DownloadIcon aria-hidden="true" />
                      <span v-if="!compact">下載上一版</span>
                    </a>
                  </Button>
                  <Button type="button" size="lg" class="px-4" :disabled="!canGenerate" @click="generate">
                    <FileOutputIcon aria-hidden="true" />
                    {{ result ? '重新產生' : `產生 PDF（${selectedPageCount} 頁）` }}
                  </Button>
                </template>
              </template>
            </ToolActionBar>
          </template>
        </WatermarkPreview>
        </Teleport>
      </div>
    </div>
  </ToolPage>
</template>
