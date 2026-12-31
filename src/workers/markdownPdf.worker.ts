import * as fontkit from 'fontkit'
import monoRanges from '@fontsource/noto-sans-mono/unicode.json'
import sansRanges from '@fontsource/noto-sans-tc/unicode.json'
import { createMarkdownPdfFontLoader } from '../utils/markdownPdfFonts'
import {
  MARKDOWN_PDF_GLYPH_BASELINE,
  MARKDOWN_PDF_GLYPH_HEIGHT,
  createMarkdownPdf,
  mapMarkdownPdfError,
  type MarkdownPdfErrorCode,
  type MarkdownPdfGlyphRasterizer,
  type MarkdownPdfWriterInput,
  type MarkdownPdfWriterResult,
} from '../utils/markdownPdfWriter'

export interface MarkdownPdfWorkerRequest {
  input: MarkdownPdfWriterInput
  jobId: number
  type: 'generate'
}

export type MarkdownPdfWorkerResponse =
  | {
      jobId: number
      pdfBuffer: ArrayBuffer
      summary: Omit<MarkdownPdfWriterResult, 'bytes'>
      type: 'success'
    }
  | {
      error: { code: MarkdownPdfErrorCode; message: string }
      jobId: number
      type: 'error'
    }

interface MarkdownPdfWorkerScope {
  addEventListener(type: 'message', listener: (event: MessageEvent<MarkdownPdfWorkerRequest>) => void): void
  postMessage(message: MarkdownPdfWorkerResponse, transfer?: Transferable[]): void
}

/** 字素圖片每 em 的像素數；內文 11pt 時約為 420 dpi，列印仍清楚。 */
const GLYPH_PIXELS_PER_EM = 64

/** 隨站部署的字型檔網址。`no-inline` 避免小於 4 KB 的分片被轉成 base64 塞進 Worker。 */
const fontUrls = new Map(
  Object.entries(
    import.meta.glob<string>(
      [
        '/node_modules/@fontsource/noto-sans-tc/files/*-{400,700}-normal.woff',
        '/node_modules/@fontsource/noto-sans-mono/files/*-{400,700}-normal.woff',
      ],
      { eager: true, import: 'default', query: '?url&no-inline' },
    ),
  ).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url]),
)

const loadFont = createMarkdownPdfFontLoader(async (filename) => {
  const url = fontUrls.get(filename)
  if (!url) {
    throw new Error(`沒有字型檔 ${filename}。`)
  }

  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`字型檔載入失敗（${response.status}）。`)
  }

  return new Uint8Array(await response.arrayBuffer())
}, fontkit.create)

const rasterizer = createGlyphRasterizer()
const workerScope = self as unknown as MarkdownPdfWorkerScope

workerScope.addEventListener('message', (event) => {
  if (event.data?.type !== 'generate') return
  void generate(event.data)
})

/** 執行一次轉換並回傳結果；Worker 會保留已解析的字型供下一次使用。 */
async function generate({ input, jobId }: MarkdownPdfWorkerRequest): Promise<void> {
  try {
    const { bytes, ...summary } = await createMarkdownPdf(input, {
      fontRanges: { mono: monoRanges, sans: sansRanges },
      loadFont,
      rasterizer,
    })
    const pdfBuffer = bytes.slice().buffer
    workerScope.postMessage({ jobId, pdfBuffer, summary, type: 'success' }, [pdfBuffer])
  } catch (error) {
    const { code, message } = mapMarkdownPdfError(error)
    workerScope.postMessage({ error: { code, message }, jobId, type: 'error' })
  }
}

/**
 * 建立以系統字型繪製字素的繪製器。
 *
 * @returns 瀏覽器不支援 `OffscreenCanvas` 2D 繪圖時為 `undefined`，寫入端會改用空心方框。
 */
function createGlyphRasterizer(): MarkdownPdfGlyphRasterizer | undefined {
  if (typeof OffscreenCanvas === 'undefined') return undefined

  const measureContext = new OffscreenCanvas(1, 1).getContext('2d')
  if (!measureContext) return undefined

  const getFont = (bold: boolean) =>
    `${bold ? 700 : 400} ${GLYPH_PIXELS_PER_EM}px system-ui, 'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', sans-serif`
  const measure = (grapheme: string, bold: boolean) => {
    measureContext.font = getFont(bold)
    return Math.max(0.1, measureContext.measureText(grapheme).width / GLYPH_PIXELS_PER_EM)
  }

  return {
    measure,
    async render(grapheme, bold, color) {
      const canvas = new OffscreenCanvas(
        Math.ceil(measure(grapheme, bold) * GLYPH_PIXELS_PER_EM),
        Math.ceil(MARKDOWN_PDF_GLYPH_HEIGHT * GLYPH_PIXELS_PER_EM),
      )
      const context = canvas.getContext('2d')
      if (!context) {
        throw new Error('瀏覽器無法繪製文字。')
      }

      context.font = getFont(bold)
      context.fillStyle = color
      context.fillText(grapheme, 0, MARKDOWN_PDF_GLYPH_BASELINE * GLYPH_PIXELS_PER_EM)
      const blob = await canvas.convertToBlob({ type: 'image/png' })
      return new Uint8Array(await blob.arrayBuffer())
    },
  }
}
