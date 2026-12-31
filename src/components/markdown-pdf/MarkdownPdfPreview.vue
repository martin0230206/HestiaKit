<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import MarkdownPdfPreviewPage from './MarkdownPdfPreviewPage.vue'

/**
 * PDF 連續捲動預覽，顯示的就是下載檔的實際內容。
 *
 * 換上新的 PDF 時保留目前的捲動位置。沒有 PDF 時顯示預設 slot。
 *
 * Slots：
 * - 預設：尚無 PDF 可以預覽時的內容。
 */
const props = defineProps<{
  /** 要預覽的 PDF；`null` 表示目前沒有結果。 */
  pdf: Blob | null
}>()

const pdfDocument = shallowRef<PDFDocumentProxy | null>(null)
const aspectRatio = ref(1)
const hasFailed = ref(false)
let loadingTask: PDFDocumentLoadingTask | null = null
let sequence = 0

/** 載入新的 PDF，完成後才換掉舊的；較舊的載入結果會被捨棄。 */
async function loadPdf(pdf: Blob | null) {
  const currentSequence = ++sequence
  const previousTask = loadingTask

  if (!pdf) {
    loadingTask = null
    pdfDocument.value = null
    hasFailed.value = false
    await previousTask?.destroy()
    return
  }

  let nextTask: PDFDocumentLoadingTask | null = null
  try {
    const pdfjs = await import('pdfjs-dist')
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
    const data = new Uint8Array(await pdf.arrayBuffer())
    if (currentSequence !== sequence) return

    nextTask = pdfjs.getDocument({ data })
    const nextDocument = await nextTask.promise
    const { height, width } = (await nextDocument.getPage(1)).getViewport({ scale: 1 })
    if (currentSequence !== sequence) {
      await nextTask.destroy()
      return
    }

    const replacedTask = loadingTask
    loadingTask = nextTask
    aspectRatio.value = width / height
    pdfDocument.value = nextDocument
    hasFailed.value = false
    await replacedTask?.destroy()
  } catch {
    if (currentSequence === sequence) {
      hasFailed.value = true
    }
    if (nextTask !== loadingTask) {
      await nextTask?.destroy()
    }
  }
}

watch(() => props.pdf, (pdf) => void loadPdf(pdf), { immediate: true })

onBeforeUnmount(() => {
  sequence += 1
  void loadingTask?.destroy()
})
</script>

<template>
  <div
    class="flex h-[60svh] min-h-56 flex-col overflow-y-auto rounded-lg bg-well-result p-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [scrollbar-width:thin] lg:h-auto lg:min-h-0 lg:flex-1"
    role="region"
    aria-label="PDF 預覽"
    tabindex="0"
  >
    <p v-if="hasFailed" class="m-auto px-4 text-center text-sm text-muted-foreground">
      無法顯示預覽，仍可下載 PDF。
    </p>
    <div v-else-if="pdfDocument" class="mx-auto grid w-full max-w-3xl gap-3">
      <MarkdownPdfPreviewPage
        v-for="pageNumber in pdfDocument.numPages"
        :key="pageNumber"
        :aspect-ratio="aspectRatio"
        :document="pdfDocument"
        :page-number="pageNumber"
      />
    </div>
    <div v-else class="m-auto px-4 text-center text-sm text-muted-foreground">
      <slot />
    </div>
  </div>
</template>
