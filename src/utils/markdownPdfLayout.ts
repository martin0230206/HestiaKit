import {
  isWideMarkdownPdfCharacter,
  type MarkdownPdfAlignment,
  type MarkdownPdfBlock,
  type MarkdownPdfInline,
  type MarkdownPdfInlineStyle,
} from './markdownPdfDocument'
import { splitMarkdownPdfGraphemes, type MarkdownPdfFontRequest, type MarkdownPdfFontStyle } from './markdownPdfFonts'

export type MarkdownPdfPaper = 'a4' | 'letter'
export type MarkdownPdfTextSize = 'large' | 'small' | 'standard'
export type MarkdownPdfMargin = 'narrow' | 'standard' | 'wide'

/** 使用者可以調整的版面設定。 */
export interface MarkdownPdfPageOptions {
  margin: MarkdownPdfMargin
  pageNumbers: boolean
  paper: MarkdownPdfPaper
  textSize: MarkdownPdfTextSize
}

/** 寬高，單位為 pt。 */
export interface MarkdownPdfSize {
  height: number
  width: number
}

/**
 * 繪圖指令。座標單位為 pt，原點在頁面左上角、y 向下；文字的 `y` 是基線位置。
 */
export type MarkdownPdfCommand =
  | {
      type: 'text'
      color: string
      font: MarkdownPdfFontStyle
      italic: boolean
      size: number
      text: string
      x: number
      y: number
    }
  | { type: 'checkbox'; checked: boolean; size: number; x: number; y: number }
  | { type: 'image'; height: number; source: string; width: number; x: number; y: number }
  | { type: 'line'; color: string; thickness: number; x1: number; x2: number; y1: number; y2: number }
  | { type: 'link'; height: number; url: string; width: number; x: number; y: number }
  | { type: 'rect'; color: string; height: number; radius: number; width: number; x: number; y: number }

/** 排版結果；每一頁是一串依序繪製的指令。 */
export interface MarkdownPdfLayout {
  pageSize: MarkdownPdfSize
  pages: MarkdownPdfCommand[][]
}

/** 排版所需的外部資訊。 */
export interface MarkdownPdfLayoutInput {
  blocks: MarkdownPdfBlock[]
  /** 可以嵌入的圖片原始尺寸，以圖片來源為鍵；不在其中的圖片改以文字標示。 */
  images: ReadonlyMap<string, MarkdownPdfSize>
  /** 取得單一字素的寬度，單位為 em。 */
  measure: (grapheme: string, font: MarkdownPdfFontStyle) => number
  options: MarkdownPdfPageOptions
}

/** 頁數超過上限時拋出，避免瀏覽器耗盡記憶體。 */
export class MarkdownPdfPageLimitError extends Error {
  constructor() {
    super(`PDF 超過 ${MARKDOWN_PDF_MAX_PAGES} 頁。`)
    this.name = 'MarkdownPdfPageLimitError'
  }
}

export const MARKDOWN_PDF_MAX_PAGES = 1_000

/** PDF 是白底文件，配色固定，不隨應用程式主題改變。 */
export const MARKDOWN_PDF_COLORS = {
  border: '#cfd6d2',
  codeBackground: '#f1f4f2',
  link: '#1558a6',
  muted: '#59665f',
  text: '#1c2420',
} as const

const PAPER_SIZES: Record<MarkdownPdfPaper, MarkdownPdfSize> = {
  a4: { height: 841.89, width: 595.28 },
  letter: { height: 792, width: 612 },
}
const MARGINS: Record<MarkdownPdfMargin, number> = { narrow: 36, standard: 56, wide: 80 }
const TEXT_SIZES: Record<MarkdownPdfTextSize, number> = { large: 13, small: 9.5, standard: 11 }

const BODY_LINE_HEIGHT = 1.65
const CODE_LINE_HEIGHT = 1.5
const CODE_SCALE = 0.88
/** 程式碼以固定格寬排列：半形一格、全形兩格，混用中英文時欄位仍會對齊。 */
const CODE_CELL_WIDTH = 0.6
const CODE_TAB_SIZE = 4
const CODE_PADDING_X = 10
const CODE_PADDING_Y = 8
const HEADING_SCALES = [1.9, 1.5, 1.25, 1.1, 1, 1]
const HEADING_LINE_HEIGHT = 1.35
const TABLE_SCALE = 0.93
const TABLE_PADDING_X = 7
const TABLE_PADDING_Y = 4
const PIXELS_TO_POINTS = 0.75
/** 文字基線在字高（1em）中的位置，對應漢字字面框。 */
const BASELINE_RATIO = 0.88

const SANS_REGULAR: MarkdownPdfFontStyle = { bold: false, family: 'sans' }
const MONO_REGULAR: MarkdownPdfFontStyle = { bold: false, family: 'mono' }

const NO_LINE_START = /^[，。、；：？！）」』】》〉〕］｝〗…—–～·‧％,.!?;:)\]}%’”»ー々]/u
const NO_LINE_END = /^[（「『【《〈〔［｛〖([{‘“«]/u

interface Frame {
  color: string
  width: number
  x: number
}

interface InlineCell {
  /** 不能在這一格之後斷行。 */
  glueNext?: boolean
  /** 不能在這一格之前斷行。 */
  gluePrevious?: boolean
  text: string
  width: number
  style: MarkdownPdfInlineStyle
}

interface InlineFormat {
  bold: boolean
  color: string
  size: number
}

interface InlineLine {
  cells: InlineCell[]
  width: number
}

interface Decoration {
  commandIndex: number
  draw: (top: number, bottom: number) => MarkdownPdfCommand
  paddingY: number
  top: number
}

interface TableCell {
  lines: InlineLine[]
}

/**
 * 列出文件中需要的文字與字型樣式，供排版前載入字型。
 *
 * @param blocks 解析後的區塊。
 */
export function collectMarkdownPdfText(blocks: MarkdownPdfBlock[]): MarkdownPdfFontRequest[] {
  // 清單編號、項目符號與頁碼不在內文中，需要另外列入。
  const requests: MarkdownPdfFontRequest[] = [{ font: SANS_REGULAR, text: '0123456789./ •–〔圖片：〕' }]
  const collectInlines = (inlines: MarkdownPdfInline[], bold: boolean) => {
    for (const inline of inlines) {
      if (inline.type === 'text') {
        requests.push({ font: getInlineFont(inline.style, bold), text: inline.text })
      }
    }
  }
  const collectBlocks = (items: MarkdownPdfBlock[]) => {
    for (const block of items) {
      switch (block.type) {
        case 'heading':
          collectInlines(block.content, true)
          break
        case 'paragraph':
          collectInlines(block.content, false)
          break
        case 'code':
          requests.push({ font: MONO_REGULAR, text: block.text })
          break
        case 'image':
          requests.push({ font: SANS_REGULAR, text: block.alt })
          break
        case 'quote':
          collectBlocks(block.blocks)
          break
        case 'list':
          block.items.forEach((item) => collectBlocks(item.blocks))
          break
        case 'table':
          block.header.forEach((cell) => collectInlines(cell, true))
          block.rows.forEach((row) => row.forEach((cell) => collectInlines(cell, false)))
          break
      }
    }
  }
  collectBlocks(blocks)

  return requests
}

/**
 * 把區塊排成固定尺寸的頁面。
 *
 * 標題會與後續內容留在同一頁，表格跨頁時重複表頭，程式碼與引用的底色跨頁時各自收尾。
 *
 * @param input 區塊、圖片尺寸、字寬函式與版面設定。
 * @returns 至少一頁的繪圖指令。
 * @throws {MarkdownPdfPageLimitError} 超過 `MARKDOWN_PDF_MAX_PAGES` 頁時。
 */
export function layoutMarkdownPdf(input: MarkdownPdfLayoutInput): MarkdownPdfLayout {
  return new LayoutEngine(input).run()
}

/**
 * 把行內內容斷成多行。
 *
 * 全形字之間可以斷行，標點不會出現在不該出現的行首或行尾；英數單字只在一行放不下時才拆開。
 *
 * @param cells 行內格，`null` 代表強制換行。
 * @param maxWidth 行寬。
 */
function breakLines(cells: Array<InlineCell | null>, maxWidth: number): InlineLine[] {
  const lines: InlineLine[] = []
  let line: InlineCell[] = []
  let width = 0
  let breakIndex = 0

  const pushLine = (content: InlineCell[]) => {
    const trimmed = [...content]
    while (trimmed.length > 0 && isBreakingSpace(trimmed[trimmed.length - 1])) trimmed.pop()
    lines.push({ cells: trimmed, width: sumWidths(trimmed) })
  }

  for (const cell of cells) {
    if (cell === null) {
      pushLine(line)
      line = []
      width = 0
      breakIndex = 0
      continue
    }

    const previous = line[line.length - 1]
    if (previous && canBreakBetween(previous, cell)) {
      breakIndex = line.length
    }

    // 容許極小的浮點誤差，避免剛好等於欄寬的內容被多斷一行。
    if (line.length > 0 && width + cell.width > maxWidth + 0.01 && !isBreakingSpace(cell)) {
      const splitIndex = breakIndex || line.length
      pushLine(line.slice(0, splitIndex))
      line = line.slice(splitIndex)
      width = sumWidths(line)
      breakIndex = 0
    }

    line.push(cell)
    width += cell.width
  }
  pushLine(line)

  return lines
}

function canBreakBetween(previous: InlineCell, next: InlineCell): boolean {
  if (previous.glueNext || next.gluePrevious || isBreakingSpace(next)) return false
  if (isBreakingSpace(previous)) return true
  if (NO_LINE_START.test(next.text) || NO_LINE_END.test(previous.text)) return false

  // 行內程式碼的內距沒有文字，視為可以斷行的邊界。
  return (
    !previous.text ||
    !next.text ||
    isWideMarkdownPdfCharacter(previous.text) ||
    isWideMarkdownPdfCharacter(next.text) ||
    (/^[-/]$/.test(previous.text) && /^[\p{L}\p{N}]/u.test(next.text))
  )
}

function isBreakingSpace(cell: InlineCell): boolean {
  return cell.text === ' ' || cell.text === '\t'
}

function sumWidths(cells: InlineCell[]): number {
  return cells.reduce((total, cell) => total + cell.width, 0)
}

function getInlineFont(style: MarkdownPdfInlineStyle, bold: boolean): MarkdownPdfFontStyle {
  return { bold: bold || style.bold, family: style.code ? 'mono' : 'sans' }
}

/** 逐頁累積繪圖指令；`y` 是目前頁面上下一個內容的頂端位置。 */
class LayoutEngine {
  private readonly input: MarkdownPdfLayoutInput
  private readonly bodySize: number
  private readonly bottom: number
  private readonly margin: number
  private readonly pageSize: MarkdownPdfSize
  private readonly pages: MarkdownPdfCommand[][] = [[]]
  private readonly decorations: Decoration[] = []
  /** 等待與第一行內容對齊的清單符號。 */
  private pendingMarkers: Array<(top: number, lineHeight: number) => void> = []
  private y: number

  constructor(input: MarkdownPdfLayoutInput) {
    this.input = input
    this.bodySize = TEXT_SIZES[input.options.textSize]
    this.margin = MARGINS[input.options.margin]
    this.pageSize = PAPER_SIZES[input.options.paper]
    this.bottom = this.pageSize.height - this.margin
    this.y = this.margin
  }

  run(): MarkdownPdfLayout {
    this.layoutBlocks(
      this.input.blocks,
      { color: MARKDOWN_PDF_COLORS.text, width: this.pageSize.width - this.margin * 2, x: this.margin },
      0,
    )

    if (this.input.options.pageNumbers) {
      this.addPageNumbers()
    }

    return { pageSize: this.pageSize, pages: this.pages }
  }

  private get page(): MarkdownPdfCommand[] {
    return this.pages[this.pages.length - 1]
  }

  /** 目前頁面的內容起點；在有底色的區塊內要加上該區塊的內距。 */
  private get contentTop(): number {
    return this.margin + this.decorations.reduce((total, { paddingY }) => total + paddingY, 0)
  }

  private get contentBottom(): number {
    return this.bottom - this.decorations.reduce((total, { paddingY }) => total + paddingY, 0)
  }

  private get remainingHeight(): number {
    return this.contentBottom - this.y
  }

  private get isAtPageTop(): boolean {
    return this.y <= this.contentTop + 0.01
  }

  private startPage() {
    if (this.pages.length >= MARKDOWN_PDF_MAX_PAGES) {
      throw new MarkdownPdfPageLimitError()
    }

    let fragmentBottom = this.y
    for (const decoration of [...this.decorations].reverse()) {
      fragmentBottom += decoration.paddingY
      this.closeDecorationFragment(decoration, fragmentBottom)
    }
    this.pages.push([])
    this.y = this.margin
    for (const decoration of this.decorations) {
      decoration.commandIndex = 0
      decoration.top = this.y
      this.y += decoration.paddingY
    }
  }

  /** 確保目前頁面還有足夠高度，不足時換頁。比整頁還高的內容不會反覆換頁。 */
  private ensureSpace(height: number) {
    if (this.remainingHeight + 0.01 < height && !this.isAtPageTop) {
      this.startPage()
    }
  }

  private openDecoration(decoration: Pick<Decoration, 'draw' | 'paddingY'>) {
    this.decorations.push({ ...decoration, commandIndex: this.page.length, top: this.y })
    this.y += decoration.paddingY
  }

  private closeDecoration() {
    const decoration = this.decorations.pop()
    if (decoration) {
      this.y += decoration.paddingY
      this.closeDecorationFragment(decoration, this.y)
    }
  }

  private closeDecorationFragment(decoration: Decoration, fragmentBottom: number) {
    const bottom = Math.min(fragmentBottom, this.bottom)
    // 還沒有任何內容就換頁時，不留下空的片段。
    if (bottom - decoration.top < 1) return

    // 底色必須畫在內容之前，因此插回區塊開始時的位置。
    this.page.splice(decoration.commandIndex, 0, decoration.draw(decoration.top, bottom))
  }

  private layoutBlocks(blocks: MarkdownPdfBlock[], frame: Frame, listDepth: number, tight = false) {
    blocks.forEach((block, index) => {
      if (index > 0) {
        this.addGap(this.getGap(blocks[index - 1], block, tight))
      }
      this.layoutBlock(block, frame, listDepth)
    })
  }

  private addGap(height: number) {
    if (!this.isAtPageTop) {
      this.y += height
    }
  }

  private getGap(previous: MarkdownPdfBlock, next: MarkdownPdfBlock, tight: boolean): number {
    if (next.type === 'heading') {
      return this.bodySize * (previous.type === 'heading' ? 0.9 : next.level <= 2 ? 1.8 : 1.4)
    }
    if (previous.type === 'heading') return this.bodySize * 0.6
    if (tight) return this.bodySize * 0.25

    return this.bodySize * 0.85
  }

  private layoutBlock(block: MarkdownPdfBlock, frame: Frame, listDepth: number) {
    switch (block.type) {
      case 'heading':
        this.layoutHeading(block.content, block.level, frame)
        break
      case 'paragraph':
        this.layoutParagraph(block.content, frame)
        break
      case 'code':
        this.layoutCode(block.text, frame)
        break
      case 'image':
        this.layoutImage(block.source, block.alt, frame)
        break
      case 'list':
        this.layoutList(block, frame, listDepth)
        break
      case 'quote':
        this.layoutQuote(block.blocks, frame)
        break
      case 'rule':
        this.layoutRule(frame)
        break
      case 'table':
        this.layoutTable(block, frame)
        break
    }
  }

  private layoutHeading(content: MarkdownPdfInline[], level: number, frame: Frame) {
    const size = this.bodySize * HEADING_SCALES[level - 1]
    const format = { bold: true, color: level === 6 ? MARKDOWN_PDF_COLORS.muted : frame.color, size }
    const lines = breakLines(this.createCells(content, format), frame.width)
    const lineHeight = size * HEADING_LINE_HEIGHT

    // 標題後至少要留得下兩行內文，避免標題獨自落在頁尾。
    this.ensureSpace(lines.length * lineHeight + this.bodySize * (0.6 + BODY_LINE_HEIGHT * 2))
    for (const line of lines) {
      this.ensureSpace(lineHeight)
      this.placeLine(line, format, frame, lineHeight)
    }

    if (level <= 2) {
      this.y += this.bodySize * 0.35
      this.addHorizontalLine(frame, this.y)
    }
  }

  private layoutParagraph(content: MarkdownPdfInline[], frame: Frame) {
    const format = { bold: false, color: frame.color, size: this.bodySize }
    const lineHeight = this.bodySize * BODY_LINE_HEIGHT
    const lines = breakLines(this.createCells(content, format), frame.width)

    lines.forEach((line, index) => {
      // 段落的第一行與最後一行不單獨落在頁尾或頁首。
      const keepsTwoLines = lines.length > 1 && (index === 0 || index === lines.length - 2)
      this.ensureSpace(keepsTwoLines ? lineHeight * 2 : lineHeight)
      this.placeLine(line, format, frame, lineHeight)
    })
  }

  private layoutList(block: Extract<MarkdownPdfBlock, { type: 'list' }>, frame: Frame, depth: number) {
    const size = this.bodySize
    const lastLabel = `${block.start + block.items.length - 1}.`
    const indent = block.ordered
      ? Math.max(size * 1.7, this.measureText(lastLabel, SANS_REGULAR) * size + size * 0.5)
      : size * 1.5
    const itemFrame = { ...frame, width: Math.max(size * 2, frame.width - indent), x: frame.x + indent }

    block.items.forEach((item, index) => {
      if (index > 0) {
        this.addGap(size * (block.loose ? 0.6 : 0.25))
      }

      this.pendingMarkers.push((top, lineHeight) => {
        const baseline = getBaseline(top, lineHeight, size)
        if (item.checked !== undefined) {
          const boxSize = size * 0.82
          this.page.push({
            type: 'checkbox',
            checked: item.checked,
            size: boxSize,
            x: frame.x + size * 0.25,
            y: top + (lineHeight - boxSize) / 2,
          })
          return
        }

        const label = block.ordered ? `${block.start + index}.` : depth % 2 === 0 ? '•' : '–'
        const labelWidth = this.measureText(label, SANS_REGULAR) * size
        this.page.push({
          type: 'text',
          color: frame.color,
          font: SANS_REGULAR,
          italic: false,
          size,
          text: label,
          x: itemFrame.x - size * 0.5 - labelWidth,
          y: baseline,
        })
      })

      if (item.blocks.length > 0) {
        this.layoutBlocks(item.blocks, itemFrame, depth + 1, !block.loose)
      }

      // 空白項目，或內容沒有可對齊的文字行時，仍要畫出符號並佔一行。
      if (this.pendingMarkers.length > 0) {
        const lineHeight = size * BODY_LINE_HEIGHT
        this.ensureSpace(lineHeight)
        this.flushMarkers(this.y, lineHeight)
        this.y += lineHeight
      }
    })
  }

  private flushMarkers(top: number, lineHeight: number) {
    const markers = this.pendingMarkers
    this.pendingMarkers = []
    markers.forEach((drawMarker) => drawMarker(top, lineHeight))
  }

  private layoutQuote(blocks: MarkdownPdfBlock[], frame: Frame) {
    const indent = this.bodySize * 1.2
    this.ensureSpace(this.bodySize * BODY_LINE_HEIGHT)
    this.openDecoration({
      draw: (top, bottom) => ({
        type: 'rect',
        color: MARKDOWN_PDF_COLORS.border,
        height: bottom - top,
        radius: 0,
        width: 3,
        x: frame.x,
        y: top,
      }),
      paddingY: 0,
    })
    this.layoutBlocks(
      blocks,
      {
        color: MARKDOWN_PDF_COLORS.muted,
        width: Math.max(this.bodySize * 2, frame.width - indent),
        x: frame.x + indent,
      },
      0,
    )
    this.closeDecoration()
  }

  private layoutCode(text: string, frame: Frame) {
    const size = this.bodySize * CODE_SCALE
    const lineHeight = size * CODE_LINE_HEIGHT
    const cellWidth = size * CODE_CELL_WIDTH
    const columns = Math.max(2, Math.floor((frame.width - CODE_PADDING_X * 2) / cellWidth + 0.001))
    const lines = text.split('\n').flatMap((line) => this.wrapCodeLine(line, columns))

    this.ensureSpace(lineHeight * Math.min(lines.length, 3) + CODE_PADDING_Y * 2)
    this.flushMarkers(this.y + CODE_PADDING_Y, lineHeight)
    this.openDecoration({
      draw: (top, bottom) => ({
        type: 'rect',
        color: MARKDOWN_PDF_COLORS.codeBackground,
        height: bottom - top,
        radius: 4,
        width: frame.width,
        x: frame.x,
        y: top,
      }),
      paddingY: CODE_PADDING_Y,
    })
    for (const line of lines) {
      this.ensureSpace(lineHeight)
      for (const segment of line) {
        this.page.push({
          type: 'text',
          color: MARKDOWN_PDF_COLORS.text,
          font: MONO_REGULAR,
          italic: false,
          size,
          text: segment.text,
          x: frame.x + CODE_PADDING_X + segment.offset * cellWidth,
          y: getBaseline(this.y, lineHeight, size),
        })
      }
      this.y += lineHeight
    }
    this.closeDecoration()
  }

  /**
   * 把一行程式碼排進固定格數，超過時折行。
   *
   * @returns 每一行的文字片段；`offset` 是以格為單位的水平位置，寬度不等於格寬的字會在格內置中。
   */
  private wrapCodeLine(line: string, columns: number): Array<Array<{ offset: number; text: string }>> {
    const rows: Array<Array<{ offset: number; text: string }>> = [[]]
    let column = 0
    let canAppend = false

    for (const grapheme of splitMarkdownPdfGraphemes(line)) {
      if (grapheme === '\t') {
        column += CODE_TAB_SIZE - (column % CODE_TAB_SIZE)
        canAppend = false
        continue
      }

      const width = this.input.measure(grapheme, MONO_REGULAR)
      const isLineArt = /^[\u2500-\u259f]$/.test(grapheme)
      const span = !isLineArt && width > CODE_CELL_WIDTH * 1.25 ? 2 : 1
      if (column > 0 && column + span > columns) {
        rows.push([])
        column = 0
        canAppend = false
      }

      const row = rows[rows.length - 1]
      const fitsGrid = Math.abs(width - CODE_CELL_WIDTH) < 0.005
      if (fitsGrid && canAppend) {
        row[row.length - 1].text += grapheme
      } else {
        row.push({ offset: column + (span - width / CODE_CELL_WIDTH) / 2, text: grapheme })
      }
      canAppend = fitsGrid
      column += span
    }

    return rows
  }

  private layoutImage(source: string, alt: string, frame: Frame) {
    const image = this.input.images.get(source)
    if (!image) {
      const label = alt ? `〔圖片：${alt}〕` : '〔圖片〕'
      const style = { bold: false, code: false, italic: false, link: '', strike: false }
      this.layoutParagraph([{ type: 'text', style, text: label }], frame)
      return
    }

    const width = image.width * PIXELS_TO_POINTS
    const height = image.height * PIXELS_TO_POINTS
    const scale = Math.min(1, frame.width / width, (this.contentBottom - this.contentTop) / height)
    this.ensureSpace(height * scale)
    this.flushMarkers(this.y, this.bodySize * BODY_LINE_HEIGHT)
    this.page.push({
      type: 'image',
      height: height * scale,
      source,
      width: width * scale,
      x: frame.x,
      y: this.y,
    })
    this.y += height * scale
  }

  private layoutRule(frame: Frame) {
    const height = this.bodySize
    this.ensureSpace(height)
    this.flushMarkers(this.y, height)
    this.addHorizontalLine(frame, this.y + height / 2)
    this.y += height
  }

  private addHorizontalLine(frame: Pick<Frame, 'width' | 'x'>, y: number) {
    this.page.push({
      type: 'line',
      color: MARKDOWN_PDF_COLORS.border,
      thickness: 0.75,
      x1: frame.x,
      x2: frame.x + frame.width,
      y1: y,
      y2: y,
    })
  }

  private layoutTable(block: Extract<MarkdownPdfBlock, { type: 'table' }>, frame: Frame) {
    const size = this.bodySize * TABLE_SCALE
    const headerFormat = { bold: true, color: frame.color, size }
    const bodyFormat = { bold: false, color: frame.color, size }
    const headerCells = block.header.map((cell) => this.createCells(cell, headerFormat))
    const bodyCells = block.rows.map((row) => row.map((cell) => this.createCells(cell, bodyFormat)))
    const widths = getColumnWidths(
      [headerCells, ...bodyCells],
      frame.width - headerCells.length * TABLE_PADDING_X * 2,
      size,
    )
    const toLines = (row: Array<Array<InlineCell | null>>): TableCell[] =>
      row.map((cells, column) => ({ lines: breakLines(cells, widths[column]) }))
    const lineHeight = size * 1.5
    const getRowHeight = (row: TableCell[]) =>
      Math.max(1, ...row.map((cell) => cell.lines.length)) * lineHeight + TABLE_PADDING_Y * 2

    const header = toLines(headerCells)
    const rows = bodyCells.map(toLines)
    const headerHeight = getRowHeight(header)
    const capacity = this.contentBottom - this.contentTop
    const repeatsHeader = headerHeight < capacity / 3
    const table = { alignments: block.alignments, frame, lineHeight, widths }
    const placeHeader = () => this.placeTableRow(header, headerFormat, table, true)
    const continueOnNextPage = () => {
      this.startPage()
      if (repeatsHeader) placeHeader()
    }

    // 表頭要和第一列留在同一頁。
    this.ensureSpace(headerHeight + (rows[0] ? Math.min(getRowHeight(rows[0]), capacity / 3) : 0))
    this.flushMarkers(this.y + TABLE_PADDING_Y, lineHeight)
    if (headerHeight <= capacity) {
      placeHeader()
    } else {
      this.placeLongTableRow(header, headerFormat, table, () => this.startPage())
    }

    for (const row of rows) {
      const height = getRowHeight(row)
      if (height <= this.remainingHeight + 0.01) {
        this.placeTableRow(row, bodyFormat, table)
      } else if (height <= capacity - (repeatsHeader ? headerHeight : 0)) {
        continueOnNextPage()
        this.placeTableRow(row, bodyFormat, table)
      } else {
        this.placeLongTableRow(row, bodyFormat, table, continueOnNextPage)
      }
    }
  }

  /** 比一頁還高的列依可用高度拆成多段。 */
  private placeLongTableRow(
    row: TableCell[],
    format: InlineFormat,
    table: Parameters<LayoutEngine['placeTableRow']>[2],
    continueOnNextPage: () => void,
  ) {
    const lineCount = Math.max(...row.map((cell) => cell.lines.length))
    let start = 0

    while (start < lineCount) {
      let fittingLines = Math.floor((this.remainingHeight - TABLE_PADDING_Y * 2 + 0.01) / table.lineHeight)
      if (fittingLines < 1) {
        continueOnNextPage()
        fittingLines = Math.max(
          1,
          Math.floor((this.remainingHeight - TABLE_PADDING_Y * 2 + 0.01) / table.lineHeight),
        )
      }

      const end = Math.min(lineCount, start + fittingLines)
      this.placeTableRow(
        row.map((cell) => ({ lines: cell.lines.slice(start, end) })),
        format,
        table,
      )
      start = end
    }
  }

  private placeTableRow(
    row: TableCell[],
    format: InlineFormat,
    table: { alignments: MarkdownPdfAlignment[]; frame: Frame; lineHeight: number; widths: number[] },
    isHeader = false,
  ) {
    const { alignments, frame, lineHeight, widths } = table
    const lineCount = Math.max(1, ...row.map((cell) => cell.lines.length))
    const height = lineCount * lineHeight + TABLE_PADDING_Y * 2
    const tableWidth = widths.reduce((total, width) => total + width + TABLE_PADDING_X * 2, 0)
    const top = this.y

    if (isHeader) {
      this.page.push({
        type: 'rect',
        color: MARKDOWN_PDF_COLORS.codeBackground,
        height,
        radius: 0,
        width: tableWidth,
        x: frame.x,
        y: top,
      })
    }

    let x = frame.x
    this.addVerticalLine(x, top, top + height)
    widths.forEach((width, column) => {
      row[column]?.lines.forEach((line, index) => {
        const space = Math.max(0, width - line.width)
        const alignment = alignments[column]
        const offset = alignment === 'right' ? space : alignment === 'center' ? space / 2 : 0
        this.drawLine(
          line,
          format,
          x + TABLE_PADDING_X + offset,
          top + TABLE_PADDING_Y + index * lineHeight,
          lineHeight,
        )
      })
      x += width + TABLE_PADDING_X * 2
      this.addVerticalLine(x, top, top + height)
    })
    // 每一列都畫上下框線；相鄰列的框線重疊在同一位置，跨頁時兩頁都會完整收尾。
    this.addHorizontalLine({ width: tableWidth, x: frame.x }, top)
    this.addHorizontalLine({ width: tableWidth, x: frame.x }, top + height)
    this.y += height
  }

  private addVerticalLine(x: number, top: number, bottom: number) {
    this.page.push({
      type: 'line',
      color: MARKDOWN_PDF_COLORS.border,
      thickness: 0.75,
      x1: x,
      x2: x,
      y1: top,
      y2: bottom,
    })
  }

  private createCells(inlines: MarkdownPdfInline[], format: InlineFormat): Array<InlineCell | null> {
    return inlines.flatMap((inline): Array<InlineCell | null> => {
      if (inline.type === 'break') return [null]

      const { style } = inline
      const font = getInlineFont(style, format.bold)
      const size = getInlineSize(style, format.size)
      const cells: InlineCell[] = splitMarkdownPdfGraphemes(inline.text).map((text) => ({
        style,
        text,
        width: this.input.measure(text, font) * size,
      }))
      if (!style.code) return cells

      const padding = { style, text: '', width: size * 0.3 }
      return [{ ...padding, glueNext: true }, ...cells, { ...padding, gluePrevious: true }]
    })
  }

  private placeLine(line: InlineLine, format: InlineFormat, frame: Frame, lineHeight: number) {
    this.flushMarkers(this.y, lineHeight)
    this.drawLine(line, format, frame.x, this.y, lineHeight)
    this.y += lineHeight
  }

  /** 畫出一行文字；連續且樣式相同的格合併成一個文字指令。 */
  private drawLine(line: InlineLine, format: InlineFormat, startX: number, top: number, lineHeight: number) {
    const baseline = getBaseline(top, lineHeight, format.size)
    let x = startX

    for (let start = 0; start < line.cells.length; ) {
      const { style } = line.cells[start]
      let end = start
      while (end < line.cells.length && line.cells[end].style === style) end += 1

      const cells = line.cells.slice(start, end)
      const width = sumWidths(cells)
      const size = getInlineSize(style, format.size)
      const color = style.link ? MARKDOWN_PDF_COLORS.link : format.color
      const leadingPadding = cells[0].text ? 0 : cells[0].width

      if (style.code) {
        this.page.push({
          type: 'rect',
          color: MARKDOWN_PDF_COLORS.codeBackground,
          height: size * 1.4,
          radius: 2.5,
          width,
          x,
          y: baseline - size * 1.05,
        })
      }
      const text = cells.map((cell) => cell.text).join('')
      if (text) {
        this.page.push({
          type: 'text',
          color,
          font: getInlineFont(style, format.bold),
          italic: style.italic,
          size,
          text,
          x: x + leadingPadding,
          y: baseline,
        })
      }
      if (style.strike) {
        this.addTextLine(x, width, baseline - size * 0.32, size, color)
      }
      if (style.link) {
        this.addTextLine(x, width, baseline + size * 0.16, size, color)
        this.page.push({ type: 'link', height: lineHeight, url: style.link, width, x, y: top })
      }

      x += width
      start = end
    }
  }

  private addTextLine(x: number, width: number, y: number, size: number, color: string) {
    this.page.push({ type: 'line', color, thickness: size * 0.05, x1: x, x2: x + width, y1: y, y2: y })
  }

  private measureText(text: string, font: MarkdownPdfFontStyle): number {
    return splitMarkdownPdfGraphemes(text).reduce(
      (total, grapheme) => total + this.input.measure(grapheme, font),
      0,
    )
  }

  private addPageNumbers() {
    const size = 8.5
    this.pages.forEach((commands, index) => {
      const text = `${index + 1} / ${this.pages.length}`
      commands.push({
        type: 'text',
        color: MARKDOWN_PDF_COLORS.muted,
        font: SANS_REGULAR,
        italic: false,
        size,
        text,
        x: (this.pageSize.width - this.measureText(text, SANS_REGULAR) * size) / 2,
        y: this.pageSize.height - this.margin / 2 + size / 2,
      })
    })
  }
}

function getBaseline(top: number, lineHeight: number, size: number): number {
  return top + (lineHeight - size) / 2 + size * BASELINE_RATIO
}

function getInlineSize(style: MarkdownPdfInlineStyle, size: number): number {
  return style.code ? size * 0.9 : size
}

/**
 * 依內容分配表格欄寬：放得下時使用自然寬度，放不下時先滿足不拆字的最小寬度，再依需求分配剩餘空間。
 */
function getColumnWidths(rows: Array<Array<Array<InlineCell | null>>>, available: number, size: number): number[] {
  const columnCount = rows[0].length
  const natural = Array<number>(columnCount).fill(size)
  const minimum = Array<number>(columnCount).fill(size)

  for (const row of rows) {
    row.slice(0, columnCount).forEach((cells, column) => {
      for (const line of breakLines(cells, Number.POSITIVE_INFINITY)) {
        natural[column] = Math.max(natural[column], line.width)
      }
      minimum[column] = Math.max(minimum[column], getLongestUnbreakableWidth(cells))
    })
  }

  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
  if (sum(natural) <= available) return natural

  const usable = Math.max(available, columnCount * 4)
  if (sum(minimum) >= usable) {
    return minimum.map((width) => (width / sum(minimum)) * usable)
  }

  const demand = natural.map((width, column) => width - minimum[column])
  const extra = usable - sum(minimum)
  return minimum.map((width, column) => width + (demand[column] / sum(demand)) * extra)
}

function getLongestUnbreakableWidth(cells: Array<InlineCell | null>): number {
  let longest = 0
  let current = 0
  cells.forEach((cell, index) => {
    const previous = cells[index - 1]
    if (!cell || !previous || canBreakBetween(previous, cell)) current = 0
    if (cell && !isBreakingSpace(cell)) {
      current += cell.width
      longest = Math.max(longest, current)
    }
  })

  return longest
}
