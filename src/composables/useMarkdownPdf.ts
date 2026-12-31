import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { createMarkdownPdfFilename } from '@/utils/markdownPdfFilename'
import type {
  MarkdownPdfMargin,
  MarkdownPdfPageOptions,
  MarkdownPdfPaper,
  MarkdownPdfTextSize,
} from '@/utils/markdownPdfLayout'
import type { MarkdownPdfWorkerRequest, MarkdownPdfWorkerResponse } from '@/workers/markdownPdf.worker'

/** 可以下載的 PDF 與其摘要。 */
export interface MarkdownPdfResult {
  blob: Blob
  omittedImageCount: number
  pageCount: number
  substitutedCharacterCount: number
  title: string
}

interface StoredMarkdownPdfState extends Partial<MarkdownPdfPageOptions> {
  source?: string
}

export const MARKDOWN_PDF_MAX_FILE_BYTES = 10 * 1024 * 1024

const STORAGE_KEY = 'hestiakit-markdown-pdf'
/** 超過此長度的內容（通常含有內嵌圖片）不寫入 localStorage，避免用完瀏覽器配額。 */
const MAX_STORED_CHARACTERS = 300_000
const UPDATE_DELAY = 400
const PAPERS: MarkdownPdfPaper[] = ['a4', 'letter']
const TEXT_SIZES: MarkdownPdfTextSize[] = ['small', 'standard', 'large']
const MARGINS: MarkdownPdfMargin[] = ['narrow', 'standard', 'wide']
const SAMPLE_SOURCE = `# 專案週報

本週完成 **登入流程** 改版，詳細規格請見 [設計文件](https://example.com/spec)。

## 進度

- [x] 完成介面設計
- [x] 串接登入 API
- [ ] 補上錯誤訊息

| 項目 | 負責人 | 完成度 |
| --- | :---: | ---: |
| 登入頁 | 小安 | 100% |
| 忘記密碼 | 阿德 | 60% |

## 備註

> 測試環境預計週五更新，更新期間可能短暫無法登入。

\`\`\`ts
const session = await login({ account, password })
\`\`\`
`

function readStoredState(): StoredMarkdownPdfState {
  try {
    const storedState = window.localStorage.getItem(STORAGE_KEY)
    const parsedState = storedState ? JSON.parse(storedState) : undefined

    return parsedState && typeof parsedState === 'object' ? parsedState : {}
  } catch {
    return {}
  }
}

function writeStoredState(state: StoredMarkdownPdfState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Storage can be unavailable in private or restricted browser contexts.
  }
}

function getStoredOption<T extends string>(value: unknown, options: T[], fallback: T): T {
  return options.find((option) => option === value) ?? fallback
}

/**
 * 管理 Markdown 轉 PDF 的輸入、版面設定與背景轉換。
 *
 * 內容或設定改變後會自動在 Web Worker 重新產生 PDF；同時只執行一個轉換，
 * 轉換期間的變更會在完成後合併成下一次轉換。內容與設定保存在 localStorage，
 * 所屬 effect scope 結束時會終止 Worker。
 */
export function useMarkdownPdf() {
  const storedState = readStoredState()
  const source = ref(typeof storedState.source === 'string' ? storedState.source : SAMPLE_SOURCE)
  const sourceFilename = ref('')
  const paper = ref(getStoredOption(storedState.paper, PAPERS, 'a4'))
  const textSize = ref(getStoredOption(storedState.textSize, TEXT_SIZES, 'standard'))
  const margin = ref(getStoredOption(storedState.margin, MARGINS, 'standard'))
  const pageNumbers = ref(storedState.pageNumbers !== false)

  const result = shallowRef<MarkdownPdfResult | null>(null)
  const issue = ref('')
  /** 每次輸入改變就遞增；與已完成的版本相同時，結果才符合目前的輸入。 */
  const revision = ref(0)
  const completedRevision = ref(-1)
  const hasSource = computed(() => Boolean(source.value.trim()))
  const isUpdating = computed(() => hasSource.value && completedRevision.value !== revision.value)
  const canDownload = computed(() => result.value !== null && !issue.value && !isUpdating.value)
  const filename = computed(() => createMarkdownPdfFilename(sourceFilename.value || result.value?.title || ''))
  const sourceStats = computed(() => ({
    characters: source.value.length,
    lines: source.value ? source.value.split(/\r\n|\r|\n/).length : 0,
  }))

  let worker: Worker | null = null
  let activeJobId: number | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  function stopWorker() {
    worker?.terminate()
    worker = null
    activeJobId = null
  }

  function completeJob(jobRevision: number, nextIssue: string) {
    activeJobId = null
    issue.value = nextIssue
    completedRevision.value = jobRevision
    if (jobRevision !== revision.value && timer === undefined) {
      generate()
    }
  }

  function getWorker(): Worker {
    if (worker) return worker

    const nextWorker = new Worker(new URL('../workers/markdownPdf.worker.ts', import.meta.url), { type: 'module' })
    nextWorker.onmessage = ({ data }: MessageEvent<MarkdownPdfWorkerResponse>) => {
      if (data.jobId !== activeJobId) return

      if (data.type === 'success') {
        result.value = {
          ...data.summary,
          blob: new Blob([data.pdfBuffer], { type: 'application/pdf' }),
        }
        completeJob(data.jobId, '')
      } else {
        completeJob(data.jobId, data.error.message)
      }
    }
    nextWorker.onerror = () => {
      const failedRevision = activeJobId ?? revision.value
      stopWorker()
      completeJob(failedRevision, '瀏覽器無法執行 PDF 轉換程序，請重新整理後再試一次。')
    }
    worker = nextWorker

    return nextWorker
  }

  function generate() {
    if (activeJobId !== null || !hasSource.value) return

    const jobId = revision.value
    activeJobId = jobId
    const request: MarkdownPdfWorkerRequest = {
      input: {
        options: {
          margin: margin.value,
          pageNumbers: pageNumbers.value,
          paper: paper.value,
          textSize: textSize.value,
        },
        source: source.value,
      },
      jobId,
      type: 'generate',
    }

    try {
      getWorker().postMessage(request)
    } catch {
      stopWorker()
      completeJob(jobId, '瀏覽器無法啟動 PDF 轉換程序。')
    }
  }

  function scheduleGeneration(delay: number) {
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = undefined
      generate()
    }, delay)
  }

  /** 清空內容與結果，並停止進行中的轉換。 */
  function clearSource() {
    source.value = ''
    sourceFilename.value = ''
  }

  /** 以範例內容取代目前的內容。 */
  function loadSample() {
    source.value = SAMPLE_SOURCE
    sourceFilename.value = ''
  }

  /**
   * 讀取 Markdown 檔案並取代目前的內容；失敗時保留原內容。
   *
   * @param file UTF-8 文字檔，上限為 `MARKDOWN_PDF_MAX_FILE_BYTES`。
   * @returns 無法讀取時的錯誤訊息，成功時為空字串。
   */
  async function importFile(file: File): Promise<string> {
    if (file.size > MARKDOWN_PDF_MAX_FILE_BYTES) {
      return '檔案超過 10 MB，請分成多份轉換。'
    }

    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      if (text.includes('\u0000')) {
        return '這不是文字檔，請選擇 Markdown 或純文字檔。'
      }

      source.value = text
      sourceFilename.value = file.name
      return ''
    } catch {
      return '無法讀取檔案，請確認是 UTF-8 編碼的文字檔。'
    }
  }

  /** 下載目前的 PDF；結果尚未符合目前輸入時不動作。 */
  function download() {
    if (!canDownload.value || !result.value) return

    const url = URL.createObjectURL(result.value.blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename.value
    link.click()
    // 部分瀏覽器在 click() 之後才開始讀取，延後釋放網址。
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  watch(
    [source, paper, textSize, margin, pageNumbers],
    (_, previousValues) => {
      revision.value += 1
      writeStoredState({
        margin: margin.value,
        pageNumbers: pageNumbers.value,
        paper: paper.value,
        textSize: textSize.value,
        ...(source.value.length <= MAX_STORED_CHARACTERS ? { source: source.value } : {}),
      })

      if (hasSource.value) {
        scheduleGeneration(previousValues[0] === undefined ? 0 : UPDATE_DELAY)
        return
      }

      clearTimeout(timer)
      timer = undefined
      // 已經沒有內容，進行中的結果不再需要；下次轉換會重新啟動 Worker。
      if (activeJobId !== null) stopWorker()
      result.value = null
      issue.value = ''
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    clearTimeout(timer)
    stopWorker()
  })

  return {
    canDownload,
    clearSource,
    download,
    filename,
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
  }
}
