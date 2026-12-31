<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { DownloadIcon } from '@lucide/vue'
import SegmentedControl from '@/components/forms/SegmentedControl.vue'
import SwitchControl from '@/components/forms/SwitchControl.vue'
import MarkdownPdfPreview from '@/components/markdown-pdf/MarkdownPdfPreview.vue'
import {
  ToolActionBar,
  ToolIsland,
  ToolPage,
  ToolSplit,
  ToolStats,
  ToolStatus,
  toolWellClass,
  type ToolStatusTone,
} from '@/components/tool-page'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useMarkdownPdf } from '@/composables/useMarkdownPdf'
import { useTransientMessage } from '@/composables/useTransientMessage'
import type { MarkdownPdfMargin, MarkdownPdfPaper, MarkdownPdfTextSize } from '@/utils/markdownPdfLayout'
import { formatPdfFileSize } from '@/utils/pdfImageConverter'

/**
 * Markdown 轉 PDF 頁面。
 *
 * 左邊輸入 Markdown，右邊是依目前設定即時產生的 PDF 預覽，預覽內容與下載檔相同。
 * 桌面（lg 以上）兩島鎖定在視窗高度內各自捲動；手機上下堆疊，下載動作移到底部浮動動作條。
 */
const {
  canDownload,
  clearSource,
  download,
  hasSource,
  importFile,
  issue,
  isUpdating,
  loadSample,
  margin,
  pageNumbers,
  paper,
  result,
  source,
  sourceStats,
  textSize,
} = useMarkdownPdf()

const { message: transientMessage, show: showTransientMessage, clear: clearTransientMessage } = useTransientMessage()

const paperOptions: Array<{ label: string; value: MarkdownPdfPaper }> = [
  { label: 'A4', value: 'a4' },
  { label: 'Letter', value: 'letter' },
]
const textSizeOptions: Array<{ label: string; value: MarkdownPdfTextSize }> = [
  { label: '小字', value: 'small' },
  { label: '標準字', value: 'standard' },
  { label: '大字', value: 'large' },
]
const marginOptions: Array<{ label: string; value: MarkdownPdfMargin }> = [
  { label: '窄邊界', value: 'narrow' },
  { label: '標準邊界', value: 'standard' },
  { label: '寬邊界', value: 'wide' },
]

const fileInput = ref<HTMLInputElement | null>(null)

// 內容改變後，上一次開檔失敗的訊息不再適用。
watch(source, () => clearTransientMessage())

/** 結果島頁尾的狀態：暫時訊息優先，其次是等待輸入、轉換中、轉換錯誤與可下載。 */
const status = computed<{ tone: ToolStatusTone; text: string; stats?: string[] }>(() => {
  if (transientMessage.value) return transientMessage.value
  if (!hasSource.value) return { tone: 'neutral', text: '等待輸入' }
  if (isUpdating.value) return { tone: 'neutral', text: result.value ? '正在更新…' : '正在產生 PDF…' }
  if (issue.value || !result.value) return { tone: 'error', text: issue.value || '無法產生 PDF' }

  const { blob, omittedImageCount, pageCount, substitutedCharacterCount } = result.value
  return {
    tone: 'success',
    text: '可下載',
    stats: [
      `${pageCount} 頁`,
      formatPdfFileSize(blob.size),
      omittedImageCount > 0 ? `${omittedImageCount} 張圖片未嵌入` : '',
      substitutedCharacterCount > 0 ? `${substitutedCharacterCount} 種字元以圖片呈現` : '',
    ],
  }
})

/**
 * 開啟 Markdown 檔案；無法讀取時在狀態區顯示原因。
 *
 * @param file 選取或拖放的檔案。
 */
async function openFile(file: File | undefined) {
  if (!file) return

  const importIssue = await importFile(file)
  if (importIssue) {
    showTransientMessage({ tone: 'error', text: importIssue }, 6000)
  }
}

/**
 * 處理檔案選擇視窗選到的檔案，並清空 input 讓同一個檔案可以再次選取。
 *
 * @param event file input 的 change 事件。
 */
function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  void openFile(input.files?.[0])
  input.value = ''
}

/**
 * 拖曳檔案經過輸入區時宣告可以放下，否則瀏覽器不會觸發 drop，而是直接開啟該檔案；拖曳文字時維持預設行為。
 *
 * @param event dragover 事件。
 */
function handleDragOver(event: DragEvent) {
  if (event.dataTransfer?.types.includes('Files')) {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
}

/**
 * 處理拖放到輸入區的檔案；拖放文字時維持瀏覽器預設行為。
 *
 * @param event drop 事件，只取第一個檔案。
 */
function handleDrop(event: DragEvent) {
  const file = event.dataTransfer?.files[0]
  if (file) {
    event.preventDefault()
    void openFile(file)
  }
}
</script>

<template>
  <ToolPage title="Markdown 轉 PDF" description="把 Markdown 排成可以選取文字的 PDF" lock-height>
    <template #options>
      <SegmentedControl v-model="paper" label="紙張" :options="paperOptions" hide-label fit />
      <SegmentedControl v-model="textSize" label="文字大小" :options="textSizeOptions" hide-label fit />
      <SegmentedControl v-model="margin" label="頁面邊界" :options="marginOptions" hide-label fit />
      <SwitchControl v-model="pageNumbers" label="頁碼" variant="pill" />
    </template>

    <ToolSplit class="lg:min-h-0">
      <template #start>
        <ToolIsland title="Markdown" class="lg:min-h-0">
          <template #actions>
            <Button variant="ghost" @click="fileInput?.click()">開啟檔案</Button>
            <Button variant="ghost" @click="loadSample">載入範例</Button>
            <Button
              variant="ghost"
              class="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/15"
              :disabled="!source"
              @click="clearSource"
            >
              清空
            </Button>
          </template>

          <input
            ref="fileInput"
            class="hidden"
            type="file"
            accept=".md,.markdown,.mdown,.txt,text/markdown,text/plain"
            @change="handleFileChange"
          />
          <Textarea
            v-model="source"
            :class="[toolWellClass(), 'min-h-56 flex-1 resize-none field-sizing-fixed p-3 font-mono leading-relaxed md:min-h-[30svh] lg:min-h-0']"
            name="markdown-pdf-source"
            placeholder="輸入或貼上 Markdown，也可以把檔案拖到這裡…"
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
            aria-label="Markdown 內容"
            @dragover="handleDragOver"
            @drop="handleDrop"
          />

          <template #footer>
            <ToolStats :items="[`${sourceStats.lines} 行`, `${sourceStats.characters} 字元`]" />
          </template>
        </ToolIsland>
      </template>

      <template #end>
        <ToolIsland variant="result" title="PDF 預覽" class="lg:min-h-0">
          <MarkdownPdfPreview :pdf="result?.blob ?? null">
            {{ isUpdating ? '正在產生 PDF…' : '預覽會顯示在這裡' }}
          </MarkdownPdfPreview>

          <template #footer>
            <ToolActionBar>
              <ToolStatus :tone="status.tone" :text="status.text" :stats="status.stats" />
              <template #actions>
                <Button size="lg" class="px-4" :disabled="!canDownload" @click="download">
                  <DownloadIcon aria-hidden="true" />
                  下載 PDF
                </Button>
              </template>
            </ToolActionBar>
          </template>
        </ToolIsland>
      </template>
    </ToolSplit>
  </ToolPage>
</template>
