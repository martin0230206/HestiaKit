<script setup lang="ts">
import { computed, type CSSProperties } from 'vue'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  FileTextIcon,
  LoaderCircleIcon,
} from '@lucide/vue'
import { ToolIsland } from '@/components/tool-page'
import { Button } from '@/components/ui/button'
import { normalizePdfWatermarkText } from '@/utils/pdfWatermark'

type PreviewState = 'idle' | 'rendering' | 'ready' | 'failed'
type WatermarkKind = 'text' | 'image'
type WatermarkLayout = 'center' | 'tile'

/**
 * PDF 浮水印的預覽島：以 CSS 疊出近似的單頁浮水印預覽。
 *
 * 根元素是結果島（`ToolIsland variant="result"`），頁碼切換在島標題列。
 * 頁面會等比例縮放到完整落在預覽凹槽內：lg 以下凹槽高度固定為 40svh，
 * lg 以上填滿浮島剩餘高度。元件不保存狀態，換頁以 `pageChange` 事件回報。
 *
 * Slots：
 * - `footer`：島頁尾，通常放 `ToolActionBar`（狀態與匯出動作）。
 */
const props = defineProps<{
  /** 目前預覽的頁面是否在套用範圍內；不在範圍時隱藏浮水印並顯示提示。 */
  isPreviewPageSelected: boolean
  /** 平鋪時的水平間距（0–100）。 */
  horizontalSpacingPercent: number
  /** 排列方式：置中或平鋪。 */
  layout: WatermarkLayout
  /** 透明度百分比（0–100）。 */
  opacityPercent: number
  /** PDF 總頁數。 */
  pageCount: number
  /** 預覽頁面的寬高比；尚未取得時以 A4 直式比例顯示。 */
  previewAspectRatio: number | null
  /** 預覽頁面底圖的 URL；空字串表示尚無底圖。 */
  previewBaseUrl: string
  /** 預覽失敗時顯示的訊息。 */
  previewMessage: string
  /** 目前預覽的頁碼（從 1 開始）。 */
  previewPageNumber: number
  /** 預覽底圖的狀態。 */
  previewState: PreviewState
  /** 旋轉角度（PDF 座標，逆時針為正）。 */
  rotation: number
  /** 浮水印尺寸百分比（5–100）。 */
  sizePercent: number
  /** 平鋪時的垂直間距（0–100）。 */
  verticalSpacingPercent: number
  /** 文字浮水印的顏色（`#rrggbb`）。 */
  watermarkColor: string
  /** 圖片浮水印的 URL；空字串表示尚未選擇。 */
  watermarkImageUrl: string
  /** 浮水印類型：文字或圖片。 */
  watermarkKind: WatermarkKind
  /** 文字浮水印的內容。 */
  watermarkText: string
}>()

const emit = defineEmits<{
  /** 使用者切換預覽頁面；參數是新的頁碼。 */
  pageChange: [pageNumber: number]
}>()

/**
 * 把數值限制在範圍內。
 *
 * @param value 原始數值。
 * @param minimum 下限。
 * @param maximum 上限。
 */
function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value))
}

const normalizedOpacity = computed(() => clamp(props.opacityPercent, 0, 100) / 100)
const normalizedSize = computed(() => clamp(props.sizePercent, 5, 100))
// PDF 使用向上的 Y 軸；CSS 使用向下的 Y 軸，因此畫面預覽要反轉角度符號。
const previewRotation = computed(() => -props.rotation)
const previewAspectRatio = computed(() => props.previewAspectRatio ?? 1 / Math.sqrt(2))
/** 提供給樣式表的頁面寬高比，用來把頁面等比例縮放到預覽凹槽內。 */
const previewPageStyle = computed<CSSProperties>(() => ({
  '--pdf-watermark-preview-ratio': String(previewAspectRatio.value),
}))
const watermarkTextLayout = computed(() => normalizePdfWatermarkText(props.watermarkText))
const watermarkTextContent = computed(() => watermarkTextLayout.value.text)
const hasWatermarkContent = computed(() =>
  props.watermarkKind === 'text'
    ? watermarkTextContent.value.length > 0
    : props.watermarkImageUrl.length > 0,
)
const showPageSelectionNotice = computed(
  () => props.previewBaseUrl.length > 0 && !props.isPreviewPageSelected,
)
const shouldShowWatermark = computed(
  () =>
    props.previewBaseUrl.length > 0 &&
    props.isPreviewPageSelected &&
    hasWatermarkContent.value,
)
const longestLineCharacterCount = computed(() =>
  Math.max(1, watermarkTextLayout.value.longestLineCharacterCount),
)
const centeredTextFontSize = computed(() =>
  clamp(normalizedSize.value / longestLineCharacterCount.value, 1.2, 18),
)
const centeredTextStyle = computed<CSSProperties>(() => ({
  color: props.watermarkColor,
  fontSize: `${centeredTextFontSize.value}cqw`,
  lineHeight: 1.2,
  opacity: normalizedOpacity.value,
  textAlign: 'center',
  transform: `translate(-50%, -50%) rotate(${previewRotation.value}deg)`,
  whiteSpace: 'pre',
}))
const centeredImageStyle = computed<CSSProperties>(() => ({
  opacity: normalizedOpacity.value,
  transform: `translate(-50%, -50%) rotate(${previewRotation.value}deg)`,
  width: `${normalizedSize.value}%`,
}))

const tileColumnCount = computed(() =>
  clamp(Math.round(150 / Math.max(15, normalizedSize.value)), 2, 6),
)
const tileRowCount = computed(() =>
  clamp(Math.ceil(tileColumnCount.value / previewAspectRatio.value) + 1, 2, 9),
)
const tileItems = computed(() =>
  Array.from({ length: tileColumnCount.value * tileRowCount.value }, (_, index) => index),
)
const tileGridStyle = computed<CSSProperties>(() => ({
  columnGap: `${0.5 + clamp(props.horizontalSpacingPercent, 0, 100) / 25}%`,
  gridTemplateColumns: `repeat(${tileColumnCount.value}, minmax(0, 1fr))`,
  gridTemplateRows: `repeat(${tileRowCount.value}, minmax(0, 1fr))`,
  rowGap: `${0.5 + clamp(props.verticalSpacingPercent, 0, 100) / 25}%`,
}))
const tiledTextStyle = computed<CSSProperties>(() => ({
  color: props.watermarkColor,
  fontSize: `${clamp(centeredTextFontSize.value / Math.max(1, tileColumnCount.value - 1), 0.8, 7)}cqw`,
  lineHeight: 1.2,
  opacity: normalizedOpacity.value,
  textAlign: 'center',
  transform: `rotate(${previewRotation.value}deg)`,
  whiteSpace: 'pre',
}))
const tiledImageStyle = computed<CSSProperties>(() => ({
  opacity: normalizedOpacity.value,
  transform: `rotate(${previewRotation.value}deg)`,
  width: `${clamp(normalizedSize.value * tileColumnCount.value * 0.6, 35, 100)}%`,
}))

const previewSummary = computed(() => {
  const watermark =
    props.watermarkKind === 'text'
      ? `文字浮水印「${watermarkTextLayout.value.lines.join('／') || '尚未輸入'}」`
      : props.watermarkImageUrl
        ? '圖片浮水印'
        : '尚未選擇浮水印圖片'
  const arrangement = props.layout === 'center' ? '置中' : '平鋪'
  const pageApplication = showPageSelectionNotice.value ? '此頁不套用浮水印；' : ''

  return `PDF 第 ${props.previewPageNumber} 頁，共 ${props.pageCount} 頁；${pageApplication}${watermark}，${arrangement}，透明度 ${props.opacityPercent}%，旋轉 ${props.rotation} 度。`
})

const canGoToPreviousPage = computed(
  () => props.previewPageNumber > 1 && props.previewState !== 'rendering',
)
const canGoToNextPage = computed(
  () => props.previewPageNumber < props.pageCount && props.previewState !== 'rendering',
)

/** 切換到上一頁（已在第一頁或預覽產生中時不動作）。 */
function goToPreviousPage() {
  if (canGoToPreviousPage.value) {
    emit('pageChange', props.previewPageNumber - 1)
  }
}

/** 切換到下一頁（已在最後一頁或預覽產生中時不動作）。 */
function goToNextPage() {
  if (canGoToNextPage.value) {
    emit('pageChange', props.previewPageNumber + 1)
  }
}
</script>

<template>
  <ToolIsland variant="result" title="預覽">
    <template #actions>
      <div class="flex items-center gap-1" role="group" aria-label="切換 PDF 預覽頁面">
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          :disabled="!canGoToPreviousPage"
          aria-label="預覽上一頁"
          title="上一頁"
          @click="goToPreviousPage"
        >
          <ChevronLeftIcon aria-hidden="true" />
        </Button>
        <p class="min-w-18 text-center text-sm tabular-nums">
          第 {{ pageCount > 0 ? previewPageNumber : 0 }} / {{ pageCount }} 頁
        </p>
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          :disabled="!canGoToNextPage"
          aria-label="預覽下一頁"
          title="下一頁"
          @click="goToNextPage"
        >
          <ChevronRightIcon aria-hidden="true" />
        </Button>
      </div>
    </template>

    <figure class="flex min-h-0 flex-1 flex-col gap-2" aria-labelledby="pdf-watermark-preview-caption">
      <div
        class="pdf-watermark-preview__stage grid h-[40svh] min-h-48 place-items-center rounded-lg bg-well-result p-3 lg:h-auto lg:min-h-0 lg:flex-1"
      >
        <div
          class="pdf-watermark-preview__page relative overflow-hidden rounded-sm shadow-md"
          :class="previewBaseUrl ? 'bg-white' : 'bg-card'"
          :style="previewPageStyle"
          :aria-busy="previewState === 'rendering'"
        >
          <img
            v-if="previewBaseUrl"
            :src="previewBaseUrl"
            alt=""
            class="absolute inset-0 size-full object-fill"
          />

          <div
            v-if="previewState === 'rendering'"
            class="absolute inset-0 z-20 grid place-items-center bg-card/80 p-4 text-center"
            role="status"
          >
            <span class="grid justify-items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircleIcon class="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              正在建立頁面預覽…
            </span>
          </div>

          <div
            v-else-if="previewState === 'failed'"
            class="absolute inset-0 grid place-items-center bg-card p-4 text-center text-sm text-pretty text-destructive"
            role="alert"
          >
            {{ previewMessage || '無法顯示這一頁的預覽。' }}
          </div>

          <div
            v-else-if="!previewBaseUrl"
            class="absolute inset-0 grid place-items-center p-4 text-center"
          >
            <span class="grid max-w-xs justify-items-center gap-3 text-sm text-pretty text-muted-foreground">
              <FileTextIcon class="size-8" aria-hidden="true" />
              選擇 PDF 後會在這裡顯示單頁預覽。
            </span>
          </div>

          <div
            v-if="shouldShowWatermark && layout === 'center'"
            class="pointer-events-none absolute inset-0 z-10 overflow-hidden"
            aria-hidden="true"
          >
            <span
              v-if="watermarkKind === 'text'"
              class="absolute top-1/2 left-1/2 max-w-none font-bold"
              :style="centeredTextStyle"
            >
              {{ watermarkTextContent }}
            </span>
            <img
              v-else
              :src="watermarkImageUrl"
              alt=""
              class="absolute top-1/2 left-1/2 h-auto max-w-none"
              :style="centeredImageStyle"
            />
          </div>

          <div
            v-else-if="shouldShowWatermark"
            class="pointer-events-none absolute inset-0 z-10 grid overflow-hidden p-[2%]"
            :style="tileGridStyle"
            aria-hidden="true"
          >
            <span
              v-for="item in tileItems"
              :key="item"
              class="grid min-h-0 min-w-0 place-items-center overflow-visible"
            >
              <span
                v-if="watermarkKind === 'text'"
                class="max-w-none font-bold"
                :style="tiledTextStyle"
              >
                {{ watermarkTextContent }}
              </span>
              <img
                v-else
                :src="watermarkImageUrl"
                alt=""
                class="h-auto max-w-full"
                :style="tiledImageStyle"
              />
            </span>
          </div>
        </div>
      </div>

      <figcaption id="pdf-watermark-preview-caption" class="text-xs text-pretty text-muted-foreground">
        <span class="sr-only">{{ previewSummary }}</span>
        <span v-if="showPageSelectionNotice" class="font-medium text-foreground">此頁不在套用範圍，不會加上浮水印。</span>
        預覽是近似值，下載後請再確認輸出的 PDF。
      </figcaption>
    </figure>

    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
  </ToolIsland>
</template>

<style scoped>
/* 預覽凹槽是尺寸容器，頁面依凹槽的寬高等比例縮放，永遠完整顯示。 */
.pdf-watermark-preview__stage {
  container-type: size;
}

/* 頁面本身也是行內尺寸容器，浮水印文字用 cqw 依頁面寬度縮放。 */
.pdf-watermark-preview__page {
  aspect-ratio: var(--pdf-watermark-preview-ratio);
  width: min(100cqw, calc(100cqh * var(--pdf-watermark-preview-ratio)));
  container-type: inline-size;
}
</style>
