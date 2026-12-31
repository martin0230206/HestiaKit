<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useElementSize, useIntersectionObserver } from '@vueuse/core'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'

/**
 * PDF 預覽中的一頁：捲動到附近時才轉譯，更新內容時先保留舊畫面，完成後再一次換上，避免閃爍。
 */
const props = defineProps<{
  /** 頁面寬高比，轉譯前用來保留空間。 */
  aspectRatio: number
  /** 已載入的 PDF。 */
  document: PDFDocumentProxy
  /** 頁碼（從 1 開始）。 */
  pageNumber: number
}>()

/** 單頁畫布的寬度上限（px），避免高解析度螢幕耗用過多記憶體。 */
const maxCanvasWidth = 1_800

const root = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const isNearby = ref(false)
const { width } = useElementSize(root)
let renderTask: RenderTask | null = null
let sequence = 0

useIntersectionObserver(
  root,
  ([entry]) => {
    isNearby.value = entry?.isIntersecting ?? false
  },
  { rootMargin: '600px 0px' },
)

/** 把頁面轉譯到暫存畫布，成功後複製到畫面上；文件更換或元件卸載時中途結果會被捨棄。 */
async function renderPage() {
  const currentSequence = ++sequence
  renderTask?.cancel()
  renderTask = null
  if (!isNearby.value || width.value === 0) return

  try {
    const page = await props.document.getPage(props.pageNumber)
    if (currentSequence !== sequence) return

    const targetWidth = Math.min(maxCanvasWidth, Math.round(width.value * (window.devicePixelRatio || 1)))
    const viewport = page.getViewport({ scale: targetWidth / page.getViewport({ scale: 1 }).width })
    const buffer = window.document.createElement('canvas')
    buffer.width = Math.ceil(viewport.width)
    buffer.height = Math.ceil(viewport.height)
    renderTask = page.render({ canvas: buffer, viewport })
    await renderTask.promise
    if (currentSequence !== sequence || !canvas.value) return

    canvas.value.width = buffer.width
    canvas.value.height = buffer.height
    canvas.value.getContext('2d')?.drawImage(buffer, 0, 0)
  } catch {
    // 轉譯被取消或文件已更換；下一次轉譯會重新繪製。
  }
}

watch([() => props.document, isNearby, width], () => void renderPage())

onBeforeUnmount(() => {
  sequence += 1
  renderTask?.cancel()
})
</script>

<template>
  <div
    ref="root"
    class="w-full overflow-hidden rounded-sm bg-white shadow-md ring-1 ring-black/10"
    :style="{ aspectRatio }"
  >
    <canvas ref="canvas" class="block size-full" role="img" :aria-label="`第 ${pageNumber} 頁`"></canvas>
  </div>
</template>
