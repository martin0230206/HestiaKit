// @vitest-environment jsdom

import { effectScope, nextTick, type EffectScope } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MarkdownPdfWorkerRequest, MarkdownPdfWorkerResponse } from '@/workers/markdownPdf.worker'
import { MARKDOWN_PDF_MAX_FILE_BYTES, useMarkdownPdf } from './useMarkdownPdf'

const STORAGE_KEY = 'hestiakit-markdown-pdf'

class MockWorker {
  static instances: MockWorker[] = []

  onerror: ((event: ErrorEvent) => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  postMessage = vi.fn<(request: MarkdownPdfWorkerRequest) => void>()
  terminate = vi.fn()

  constructor() {
    MockWorker.instances.push(this)
  }

  get lastRequest(): MarkdownPdfWorkerRequest {
    return this.postMessage.mock.calls.at(-1)![0]
  }

  /** 以成功結果回應最近一次請求。 */
  succeed(title = '標題') {
    const response: MarkdownPdfWorkerResponse = {
      jobId: this.lastRequest.jobId,
      pdfBuffer: new ArrayBuffer(8),
      summary: { omittedImageCount: 0, pageCount: 1, substitutedCharacterCount: 0, title },
      type: 'success',
    }
    this.onmessage?.({ data: response } as MessageEvent)
  }
}

let scope: EffectScope

function setup() {
  scope = effectScope()
  return scope.run(() => useMarkdownPdf())!
}

async function settle(milliseconds = 400) {
  await nextTick()
  vi.advanceTimersByTime(milliseconds)
}

function createFile(content: BlobPart, name = '筆記.md'): File {
  return new File([content], name, { type: 'text/markdown' })
}

describe('useMarkdownPdf', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('Worker', MockWorker)
    MockWorker.instances = []
    window.localStorage.clear()
  })

  afterEach(() => {
    scope?.stop()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('載入後自動轉換範例，完成後可以下載', async () => {
    const tool = setup()
    await settle(0)
    const [worker] = MockWorker.instances

    expect(worker.lastRequest.input.options).toEqual({
      margin: 'standard', pageNumbers: true, paper: 'a4', textSize: 'standard',
    })
    expect(tool.canDownload.value).toBe(false)
    worker.succeed('專案: 週報')
    expect(tool.canDownload.value).toBe(true)
    expect(tool.filename.value).toBe('專案- 週報.pdf')
  })

  it('連續輸入只轉換最後的內容，轉換期間的變更會在完成後補做一次', async () => {
    const tool = setup()
    await settle(0)
    const [worker] = MockWorker.instances
    worker.succeed()

    tool.source.value = 'a'
    await settle(100)
    tool.source.value = 'ab'
    await settle()
    expect(worker.postMessage).toHaveBeenCalledTimes(2)
    expect(worker.lastRequest.input.source).toBe('ab')

    tool.source.value = 'abc'
    await settle()
    tool.paper.value = 'letter'
    await settle()
    expect(worker.postMessage).toHaveBeenCalledTimes(2)

    worker.succeed()
    expect(tool.canDownload.value).toBe(false)
    expect(worker.postMessage).toHaveBeenCalledTimes(3)
    expect(worker.lastRequest.input).toMatchObject({ options: { paper: 'letter' }, source: 'abc' })
    worker.succeed()
    expect(tool.canDownload.value).toBe(true)
  })

  it('清空時移除結果並停止進行中的轉換', async () => {
    const tool = setup()
    await settle(0)
    tool.clearSource()
    await settle()

    expect(MockWorker.instances[0].terminate).toHaveBeenCalled()
    expect(tool.result.value).toBeNull()
    expect(tool.isUpdating.value).toBe(false)
    expect(tool.canDownload.value).toBe(false)
  })

  it('轉換失敗時顯示原因，修改內容後可以恢復', async () => {
    const tool = setup()
    await settle(0)
    const [worker] = MockWorker.instances
    worker.onmessage?.({
      data: { error: { code: 'FONT_UNAVAILABLE', message: '無法載入字型' }, jobId: worker.lastRequest.jobId, type: 'error' },
    } as MessageEvent)
    expect(tool.issue.value).toBe('無法載入字型')
    expect(tool.canDownload.value).toBe(false)

    tool.source.value = '重試'
    await settle()
    worker.succeed()
    expect(tool.issue.value).toBe('')
    expect(tool.canDownload.value).toBe(true)
  })

  it('Worker 異常後下一次轉換會建立新的 Worker', async () => {
    const tool = setup()
    await settle(0)
    MockWorker.instances[0].onerror?.(new ErrorEvent('error'))
    expect(tool.issue.value).not.toBe('')
    expect(tool.isUpdating.value).toBe(false)

    tool.source.value = '重試'
    await settle()
    expect(MockWorker.instances).toHaveLength(2)
    MockWorker.instances[1].succeed()
    expect(tool.canDownload.value).toBe(true)
  })

  it('匯入檔案後以原檔名命名，無法讀取時保留原內容', async () => {
    const tool = setup()
    await expect(tool.importFile(createFile('# 內容'))).resolves.toBe('')
    expect(tool.source.value).toBe('# 內容')
    expect(tool.filename.value).toBe('筆記.pdf')

    await expect(tool.importFile(createFile(new Uint8Array([0xff, 0xfe, 0x41])))).resolves.toContain('UTF-8')
    await expect(tool.importFile(createFile('a\u0000b'))).resolves.toContain('不是文字檔')
    await expect(tool.importFile(createFile(new Uint8Array(MARKDOWN_PDF_MAX_FILE_BYTES + 1)))).resolves.toContain('10 MB')
    expect(tool.source.value).toBe('# 內容')
  })

  it('還原內容與設定，忽略無效的設定值', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ margin: 'wide', pageNumbers: false, paper: 'b5', source: '已保存', textSize: 'large' }),
    )
    const tool = setup()

    expect(tool.source.value).toBe('已保存')
    expect(tool.margin.value).toBe('wide')
    expect(tool.pageNumbers.value).toBe(false)
    expect(tool.paper.value).toBe('a4')
    expect(tool.textSize.value).toBe('large')
  })

  it('過長的內容不寫入 localStorage', async () => {
    const tool = setup()
    tool.source.value = '字'.repeat(300_001)
    await nextTick()

    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!)).not.toHaveProperty('source')
  })
})
