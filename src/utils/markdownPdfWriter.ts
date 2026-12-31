import { PDFDocument, PDFHexString, degrees, rgb, type PDFFont, type PDFImage, type PDFPage } from '@pdfme/pdf-lib'
import { parseMarkdownPdfDocument, type MarkdownPdfBlock } from './markdownPdfDocument'
import {
  createMarkdownPdfFontResolver,
  splitMarkdownPdfGraphemes,
  type MarkdownPdfFontFace,
  type MarkdownPdfFontLoader,
  type MarkdownPdfFontRanges,
  type MarkdownPdfFontSet,
  type MarkdownPdfFontStyle,
} from './markdownPdfFonts'
import {
  MARKDOWN_PDF_COLORS,
  MARKDOWN_PDF_MAX_PAGES,
  MarkdownPdfPageLimitError,
  collectMarkdownPdfText,
  layoutMarkdownPdf,
  type MarkdownPdfCommand,
  type MarkdownPdfPageOptions,
  type MarkdownPdfSize,
} from './markdownPdfLayout'

/** 單次轉換可接受的 Markdown 長度（UTF-16 字元數），不計內嵌圖片的 data URI。 */
export const MARKDOWN_PDF_MAX_CHARACTERS = 300_000

/** 內建字型沒有的字元（例如 emoji）改以系統字型畫成圖片。 */
export interface MarkdownPdfGlyphRasterizer {
  /** 取得字素寬度，單位為 em。 */
  measure(grapheme: string, bold: boolean): number
  /**
   * 把字素畫成透明底 PNG。
   *
   * 圖片寬度為 `measure()` 的結果，高度為 `MARKDOWN_PDF_GLYPH_HEIGHT` em，
   * 基線距離頂端 `MARKDOWN_PDF_GLYPH_BASELINE` em。
   */
  render(grapheme: string, bold: boolean, color: string): Promise<Uint8Array>
}

/** 字素圖片的高度與基線位置，單位為 em。 */
export const MARKDOWN_PDF_GLYPH_HEIGHT = 1.5
export const MARKDOWN_PDF_GLYPH_BASELINE = 1.1

/** 寫入 PDF 所需的外部資源；由 Worker 或測試提供。 */
export interface MarkdownPdfResources {
  fontRanges: MarkdownPdfFontRanges
  loadFont: MarkdownPdfFontLoader
  /** 未提供時，內建字型沒有的字元會以空心方框表示。 */
  rasterizer?: MarkdownPdfGlyphRasterizer
}

export interface MarkdownPdfWriterInput {
  options: MarkdownPdfPageOptions
  source: string
}

/** 產生結果。 */
export interface MarkdownPdfWriterResult {
  bytes: Uint8Array
  /** 未嵌入、改以文字標示的圖片數，包含外部圖片與無法解析的圖片。 */
  omittedImageCount: number
  pageCount: number
  /** 內建字型沒有、改以圖片或方框呈現的相異字元數；這些字元無法從 PDF 選取。 */
  substitutedCharacterCount: number
  /** 文件標題，沒有標題時為空字串。 */
  title: string
}

export type MarkdownPdfErrorCode = 'EMPTY' | 'FONT_UNAVAILABLE' | 'TOO_LONG' | 'TOO_MANY_PAGES' | 'UNKNOWN'

const ERROR_MESSAGES: Record<MarkdownPdfErrorCode, string> = {
  EMPTY: '沒有可以轉換的內容。',
  FONT_UNAVAILABLE: '無法載入 PDF 字型，請檢查網路連線後再試一次。',
  TOO_LONG: `文字超過 ${MARKDOWN_PDF_MAX_CHARACTERS.toLocaleString('en-US')} 字元，請分成多份轉換。`,
  TOO_MANY_PAGES: `內容超過 ${MARKDOWN_PDF_MAX_PAGES.toLocaleString('en-US')} 頁，請分成多份轉換。`,
  UNKNOWN: '產生 PDF 時發生未預期的錯誤。',
}

/** 可以直接顯示給使用者的轉換錯誤。 */
export class MarkdownPdfError extends Error {
  readonly code: MarkdownPdfErrorCode

  constructor(code: MarkdownPdfErrorCode) {
    super(ERROR_MESSAGES[code])
    this.name = 'MarkdownPdfError'
    this.code = code
  }
}

/**
 * 把任意錯誤轉成 `MarkdownPdfError`。
 *
 * @param error 捕捉到的錯誤。
 */
export function mapMarkdownPdfError(error: unknown): MarkdownPdfError {
  if (error instanceof MarkdownPdfError) return error

  return new MarkdownPdfError(error instanceof MarkdownPdfPageLimitError ? 'TOO_MANY_PAGES' : 'UNKNOWN')
}

/** 停用連字，讓排版時逐字計算的寬度與實際輸出一致。 */
const FONT_FEATURES = { calt: false, clig: false, dlig: false, kern: false, liga: false }
const ITALIC_ANGLE = 12

/**
 * 把 Markdown 轉成 PDF。文字保留為可選取、可搜尋的文字，只嵌入實際用到的字形。
 *
 * @param input Markdown 原始文字與版面設定。
 * @param resources 字型來源與字素繪製器；網路請求只會由 `loadFont` 發出。
 * @throws {MarkdownPdfError} 內容為空、過長、頁數過多或字型無法載入時。
 */
export async function createMarkdownPdf(
  input: MarkdownPdfWriterInput,
  resources: MarkdownPdfResources,
): Promise<MarkdownPdfWriterResult> {
  if (getTextLength(input.source) > MARKDOWN_PDF_MAX_CHARACTERS) {
    throw new MarkdownPdfError('TOO_LONG')
  }

  const { blocks, externalImageCount, title } = parseMarkdownPdfDocument(input.source)
  if (blocks.length === 0) {
    throw new MarkdownPdfError('EMPTY')
  }

  const fonts = await loadFonts(blocks, resources)
  const pdf = await PDFDocument.create()
  const { images, failedImageCount } = await embedImages(pdf, blocks)
  const substituted = new Set<string>()
  const measure = createMeasure(fonts, resources.rasterizer, substituted)
  const layout = layoutMarkdownPdf({ blocks, images, measure, options: input.options })
  const painter = new PagePainter(pdf, { fonts, images, measure, rasterizer: resources.rasterizer })

  pdf.setTitle(title || 'Markdown')
  pdf.setCreator('HestiaKit')
  pdf.setLanguage('zh-Hant')
  for (const commands of layout.pages) {
    await painter.paint(pdf.addPage([layout.pageSize.width, layout.pageSize.height]), commands)
  }

  return {
    bytes: await pdf.save(),
    omittedImageCount: externalImageCount + failedImageCount,
    pageCount: layout.pages.length,
    substitutedCharacterCount: substituted.size,
    title,
  }
}

function getTextLength(source: string): number {
  let length = source.length
  for (const [dataUri] of source.matchAll(/data:image\/[a-z+]+;base64,[a-z\d+/=]+/gi)) {
    length -= dataUri.length
  }

  return length
}

async function loadFonts(blocks: MarkdownPdfBlock[], resources: MarkdownPdfResources): Promise<MarkdownPdfFontSet> {
  try {
    return await createMarkdownPdfFontResolver(
      resources.fontRanges,
      resources.loadFont,
    )(collectMarkdownPdfText(blocks))
  } catch {
    throw new MarkdownPdfError('FONT_UNAVAILABLE')
  }
}

function createMeasure(
  fonts: MarkdownPdfFontSet,
  rasterizer: MarkdownPdfGlyphRasterizer | undefined,
  substituted: Set<string>,
) {
  const widths = new Map<string, number>()

  return (grapheme: string, font: MarkdownPdfFontStyle): number => {
    const key = `${font.family}:${font.bold}:${grapheme}`
    const cachedWidth = widths.get(key)
    if (cachedWidth !== undefined) return cachedWidth

    const face = fonts.resolve(grapheme, font)
    let width: number
    if (face) {
      width = face.program.glyphForCodePoint(grapheme.codePointAt(0)!).advanceWidth / face.program.unitsPerEm
    } else if (!grapheme.trim()) {
      width = 0.5
    } else {
      width = rasterizer?.measure(grapheme, font.bold) ?? 1
      substituted.add(grapheme)
    }

    widths.set(key, width)
    return width
  }
}

async function embedImages(pdf: PDFDocument, blocks: MarkdownPdfBlock[]) {
  const images = new Map<string, PDFImage>()
  const failedSources = new Set<string>()
  let failedImageCount = 0

  const visit = async (items: MarkdownPdfBlock[]): Promise<void> => {
    for (const block of items) {
      if (block.type === 'quote') {
        await visit(block.blocks)
      } else if (block.type === 'list') {
        for (const item of block.items) await visit(item.blocks)
      } else if (block.type === 'image') {
        if (!images.has(block.source) && !failedSources.has(block.source)) {
          try {
            const bytes = decodeDataUri(block.source)
            const isPng = /^data:image\/png/i.test(block.source)
            images.set(block.source, isPng ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes))
          } catch {
            failedSources.add(block.source)
          }
        }
        if (failedSources.has(block.source)) failedImageCount += 1
      }
    }
  }
  await visit(blocks)

  return { failedImageCount, images }
}

function decodeDataUri(source: string): Uint8Array {
  const binary = atob(source.slice(source.indexOf(',') + 1).replace(/\s+/g, ''))
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

interface PainterResources {
  fonts: MarkdownPdfFontSet
  images: ReadonlyMap<string, PDFImage & MarkdownPdfSize>
  measure: (grapheme: string, font: MarkdownPdfFontStyle) => number
  rasterizer?: MarkdownPdfGlyphRasterizer
}

type TextCommand = Extract<MarkdownPdfCommand, { type: 'text' }>

/** 把繪圖指令寫進 PDF 頁面，並在文件範圍內重複使用字型與字素圖片。 */
class PagePainter {
  private readonly pdf: PDFDocument
  private readonly resources: PainterResources
  private readonly embeddedFonts = new Map<string, Promise<PDFFont>>()
  private readonly glyphImages = new Map<string, Promise<PDFImage>>()

  constructor(pdf: PDFDocument, resources: PainterResources) {
    this.pdf = pdf
    this.resources = resources
  }

  async paint(page: PDFPage, commands: MarkdownPdfCommand[]): Promise<void> {
    const pageHeight = page.getHeight()

    for (const command of commands) {
      switch (command.type) {
        case 'text':
          await this.paintText(page, command, pageHeight - command.y)
          break
        case 'rect':
          page.drawRectangle({
            color: parseColor(command.color),
            height: command.height,
            radius: Math.min(command.radius, command.height / 2, command.width / 2),
            width: command.width,
            x: command.x,
            y: pageHeight - command.y - command.height,
          })
          break
        case 'line':
          page.drawLine({
            color: parseColor(command.color),
            end: { x: command.x2, y: pageHeight - command.y2 },
            start: { x: command.x1, y: pageHeight - command.y1 },
            thickness: command.thickness,
          })
          break
        case 'image':
          page.drawImage(this.resources.images.get(command.source)!, {
            height: command.height,
            width: command.width,
            x: command.x,
            y: pageHeight - command.y - command.height,
          })
          break
        case 'checkbox':
          this.paintCheckbox(page, command, pageHeight)
          break
        case 'link':
          this.addLink(page, command, pageHeight)
          break
      }
    }
  }

  /** 依字型把文字切成多段繪製；沒有字型的字素改用圖片或空心方框。 */
  private async paintText(page: PDFPage, command: TextCommand, y: number) {
    let x = command.x
    let run = { face: null as MarkdownPdfFontFace | null, text: '', x }

    const flush = async () => {
      if (run.face && run.text) {
        page.drawText(run.text, {
          color: parseColor(command.color),
          font: await this.embedFont(run.face),
          size: command.size,
          x: run.x,
          y,
          ...(command.italic ? { ySkew: degrees(ITALIC_ANGLE) } : {}),
        })
      }
    }

    for (const grapheme of splitMarkdownPdfGraphemes(command.text)) {
      const face = this.resources.fonts.resolve(grapheme, command.font)
      if (face !== run.face) {
        await flush()
        run = { face, text: '', x }
      }

      const width = this.resources.measure(grapheme, command.font) * command.size
      if (face) {
        run.text += grapheme
      } else if (grapheme.trim()) {
        await this.paintSubstitute(page, command, grapheme, { width, x, y })
      }
      x += width
    }
    await flush()
  }

  private async paintSubstitute(
    page: PDFPage,
    command: TextCommand,
    grapheme: string,
    position: { width: number; x: number; y: number },
  ) {
    const { rasterizer } = this.resources
    const { size } = command
    if (!rasterizer) {
      page.drawRectangle({
        borderColor: parseColor(command.color),
        borderWidth: size * 0.05,
        height: size * 0.7,
        width: position.width * 0.8,
        x: position.x + position.width * 0.1,
        y: position.y,
      })
      return
    }

    const key = `${grapheme}:${command.font.bold}:${command.color}`
    let image = this.glyphImages.get(key)
    if (!image) {
      image = rasterizer
        .render(grapheme, command.font.bold, command.color)
        .then((bytes) => this.pdf.embedPng(bytes))
      this.glyphImages.set(key, image)
    }
    page.drawImage(await image, {
      height: MARKDOWN_PDF_GLYPH_HEIGHT * size,
      width: position.width,
      x: position.x,
      y: position.y - (MARKDOWN_PDF_GLYPH_HEIGHT - MARKDOWN_PDF_GLYPH_BASELINE) * size,
    })
  }

  private paintCheckbox(
    page: PDFPage,
    { checked, size, x, y }: Extract<MarkdownPdfCommand, { type: 'checkbox' }>,
    pageHeight: number,
  ) {
    const bottom = pageHeight - y - size
    const color = parseColor(MARKDOWN_PDF_COLORS.muted)
    page.drawRectangle({
      borderColor: color,
      borderWidth: size * 0.09,
      height: size,
      radius: size * 0.15,
      width: size,
      x,
      y: bottom,
      ...(checked ? { color } : {}),
    })
    if (!checked) return

    const points = [
      { x: x + size * 0.22, y: bottom + size * 0.5 },
      { x: x + size * 0.42, y: bottom + size * 0.28 },
      { x: x + size * 0.78, y: bottom + size * 0.72 },
    ]
    for (const [start, end] of [points.slice(0, 2), points.slice(1)]) {
      page.drawLine({ color: rgb(1, 1, 1), end, start, thickness: size * 0.12 })
    }
  }

  private addLink(
    page: PDFPage,
    command: Extract<MarkdownPdfCommand, { type: 'link' }>,
    pageHeight: number,
  ) {
    const { context } = this.pdf
    // 網址已正規化為 ASCII；以十六進位字串寫入，不必處理括號等跳脫字元。
    const hexUrl = Array.from(new TextEncoder().encode(command.url), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
    const annotation = context.obj({
      A: { S: 'URI', Type: 'Action', URI: PDFHexString.of(hexUrl) },
      Border: [0, 0, 0],
      Rect: [
        command.x,
        pageHeight - command.y - command.height,
        command.x + command.width,
        pageHeight - command.y,
      ],
      Subtype: 'Link',
      Type: 'Annot',
    })
    page.node.addAnnot(context.register(annotation))
  }

  private embedFont(face: MarkdownPdfFontFace): Promise<PDFFont> {
    let font = this.embeddedFonts.get(face.id)
    if (!font) {
      // 字型已由載入器解析過；直接交給 pdf-lib，避免每次轉換都重新解析。
      this.pdf.registerFontkit({ create: () => face.program as never })
      font = this.pdf.embedFont(face.bytes, { features: FONT_FEATURES, subset: true })
      this.embeddedFonts.set(face.id, font)
    }

    return font
  }
}

function parseColor(value: string) {
  const channel = (offset: number) => Number.parseInt(value.slice(offset, offset + 2), 16) / 255
  return rgb(channel(1), channel(3), channel(5))
}
