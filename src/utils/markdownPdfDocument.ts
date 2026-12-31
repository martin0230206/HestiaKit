import { Marked, type Token, type Tokens } from 'marked'

/** 行內文字的樣式。`link` 是已通過檢查的網址，沒有連結時為空字串。 */
export interface MarkdownPdfInlineStyle {
  bold: boolean
  code: boolean
  italic: boolean
  link: string
  strike: boolean
}

/** 段落、標題與表格儲存格內的行內內容。 */
export type MarkdownPdfInline =
  | { type: 'text'; style: MarkdownPdfInlineStyle; text: string }
  | { type: 'break' }

/** 表格欄的對齊方式。 */
export type MarkdownPdfAlignment = 'center' | 'left' | 'right'

/** 清單項目。`checked` 只有待辦清單項目才有值。 */
export interface MarkdownPdfListItem {
  blocks: MarkdownPdfBlock[]
  checked?: boolean
}

/** 排版引擎使用的區塊。 */
export type MarkdownPdfBlock =
  | { type: 'code'; text: string }
  | { type: 'heading'; content: MarkdownPdfInline[]; level: number }
  | { type: 'image'; alt: string; source: string }
  | { type: 'list'; items: MarkdownPdfListItem[]; loose: boolean; ordered: boolean; start: number }
  | { type: 'paragraph'; content: MarkdownPdfInline[] }
  | { type: 'quote'; blocks: MarkdownPdfBlock[] }
  | { type: 'rule' }
  | {
      type: 'table'
      alignments: MarkdownPdfAlignment[]
      header: MarkdownPdfInline[][]
      rows: MarkdownPdfInline[][][]
    }

/** 解析後的 Markdown 文件。 */
export interface MarkdownPdfDocument {
  blocks: MarkdownPdfBlock[]
  /** 因隱私考量不下載、改以文字標示的圖片數。 */
  externalImageCount: number
  /** 第一個標題的純文字，沒有標題時為空字串。 */
  title: string
}

/** 解析過程中的行內內容；圖片在組成區塊時才決定獨立成塊或改為文字。 */
type InlineDraft = MarkdownPdfInline | { type: 'image'; alt: string; source: string }

interface ParseContext {
  externalImageCount: number
}

const PLAIN_STYLE: MarkdownPdfInlineStyle = {
  bold: false,
  code: false,
  italic: false,
  link: '',
  strike: false,
}

const EMBEDDABLE_IMAGE_PATTERN = /^data:image\/(?:png|jpe?g);base64,[a-z\d+/=\s]+$/i
const WIDE_CHARACTER_PATTERN =
  /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|[\u{20000}-\u{3fffd}]/u

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  apos: "'",
  bull: '•',
  cent: '¢',
  copy: '©',
  darr: '↓',
  deg: '°',
  divide: '÷',
  emsp: ' ',
  ensp: ' ',
  euro: '€',
  ge: '≥',
  gt: '>',
  harr: '↔',
  hellip: '…',
  laquo: '«',
  larr: '←',
  ldquo: '“',
  le: '≤',
  lsquo: '‘',
  lt: '<',
  mdash: '—',
  middot: '·',
  nbsp: '\u00a0',
  ndash: '–',
  ne: '≠',
  plusmn: '±',
  quot: '"',
  raquo: '»',
  rarr: '→',
  rdquo: '”',
  reg: '®',
  rsquo: '’',
  times: '×',
  trade: '™',
  uarr: '↑',
  yen: '¥',
}

const markdownParser = new Marked({ gfm: true })

/**
 * 判斷字元是否為全形寬度的東亞文字或標點，用於斷行與等寬排版。
 *
 * @param character 單一字元或字素。
 */
export function isWideMarkdownPdfCharacter(character: string): boolean {
  return WIDE_CHARACTER_PATTERN.test(character)
}

/**
 * 只保留可以安全放進 PDF 的外部連結。
 *
 * @param href Markdown 內的連結。
 * @returns 正規化為 ASCII 的 http、https 或 mailto 網址；相對路徑、錨點與其他協定回傳空字串。
 */
export function normalizeMarkdownPdfLink(href: string): string {
  try {
    const url = new URL(href)
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : ''
  } catch {
    return ''
  }
}

/**
 * 把 Markdown（GFM）解析成排版用的區塊。
 *
 * 不會發出任何網路請求：只有 PNG／JPEG 的 data URI 會成為圖片區塊，
 * 其他圖片改以文字標示並計入 `externalImageCount`。原始 HTML 只保留文字，開頭的 YAML front matter 會略過。
 *
 * @param source Markdown 原始文字。
 */
export function parseMarkdownPdfDocument(source: string): MarkdownPdfDocument {
  const context: ParseContext = { externalImageCount: 0 }
  const blocks = convertBlocks(markdownParser.lexer(normalizeSource(source)), context)

  return {
    blocks,
    externalImageCount: context.externalImageCount,
    title: findTitle(blocks),
  }
}

function normalizeSource(source: string): string {
  return source
    .replace(/\r\n?/g, '\n')
    // 移除控制字元與零寬字元，保留組合 emoji 需要的 ZWJ（U+200D）。
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u00ad\u200b\u200e\u200f\u2060\ufeff]/g, '')
    .replace(/^---\n(?:[\w-]+:.*\n|[ \t]+.*\n|- .*\n|\n)+---[ \t]*(?:\n|$)/, '')
    .normalize('NFC')
}

function convertBlocks(tokens: Token[], context: ParseContext): MarkdownPdfBlock[] {
  const blocks: MarkdownPdfBlock[] = []

  for (const token of tokens) {
    switch (token.type) {
      case 'heading': {
        const content = toTextInlines(convertInlines((token as Tokens.Heading).tokens, PLAIN_STYLE, context), context)
        if (content.length > 0) {
          blocks.push({ type: 'heading', content, level: (token as Tokens.Heading).depth })
        }
        break
      }
      case 'paragraph':
      case 'text': {
        const children = (token as Tokens.Paragraph).tokens ?? [token]
        blocks.push(...splitParagraph(convertInlines(children, PLAIN_STYLE, context)))
        break
      }
      case 'code':
        blocks.push({ type: 'code', text: (token as Tokens.Code).text })
        break
      case 'blockquote':
        blocks.push({ type: 'quote', blocks: convertBlocks((token as Tokens.Blockquote).tokens, context) })
        break
      case 'list':
        blocks.push(convertList(token as Tokens.List, context))
        break
      case 'table':
        blocks.push(convertTable(token as Tokens.Table, context))
        break
      case 'hr':
        blocks.push({ type: 'rule' })
        break
      case 'html': {
        const content = convertHtmlBlock((token as Tokens.HTML).text)
        if (content.length > 0) {
          blocks.push({ type: 'paragraph', content })
        }
        break
      }
      default:
        break
    }
  }

  return blocks
}

function convertList(token: Tokens.List, context: ParseContext): MarkdownPdfBlock {
  return {
    type: 'list',
    items: token.items.map((item) => ({
      blocks: convertBlocks(item.tokens, context),
      ...(item.task ? { checked: Boolean(item.checked) } : {}),
    })),
    loose: token.loose,
    ordered: token.ordered,
    start: typeof token.start === 'number' ? token.start : 1,
  }
}

function convertTable(token: Tokens.Table, context: ParseContext): MarkdownPdfBlock {
  const convertCell = (cell: Tokens.TableCell) =>
    toTextInlines(convertInlines(cell.tokens, PLAIN_STYLE, context), context)

  return {
    type: 'table',
    alignments: token.align.map((alignment) => alignment ?? 'left'),
    header: token.header.map(convertCell),
    rows: token.rows.map((row) => row.map(convertCell)),
  }
}

function convertInlines(tokens: Token[], style: MarkdownPdfInlineStyle, context: ParseContext): InlineDraft[] {
  const inlines: InlineDraft[] = []
  const pushText = (text: string, textStyle = style) => {
    if (text) {
      inlines.push({ type: 'text', style: textStyle, text })
    }
  }

  for (const token of tokens) {
    switch (token.type) {
      case 'text':
        if ((token as Tokens.Text).tokens) {
          inlines.push(...convertInlines((token as Tokens.Text).tokens!, style, context))
        } else {
          pushText(decodeEntities((token as Tokens.Text).text))
        }
        break
      case 'escape':
        pushText((token as Tokens.Escape).text)
        break
      case 'strong':
        inlines.push(...convertInlines((token as Tokens.Strong).tokens, { ...style, bold: true }, context))
        break
      case 'em':
        inlines.push(...convertInlines((token as Tokens.Em).tokens, { ...style, italic: true }, context))
        break
      case 'del':
        inlines.push(...convertInlines((token as Tokens.Del).tokens, { ...style, strike: true }, context))
        break
      case 'codespan':
        pushText((token as Tokens.Codespan).text, { ...style, code: true })
        break
      case 'link': {
        const link = token as Tokens.Link
        inlines.push(
          ...convertInlines(link.tokens, { ...style, link: normalizeMarkdownPdfLink(link.href) }, context),
        )
        break
      }
      case 'image': {
        const image = token as Tokens.Image
        const alt = decodeEntities(image.text)
        if (EMBEDDABLE_IMAGE_PATTERN.test(image.href)) {
          inlines.push({ type: 'image', alt, source: image.href })
        } else {
          context.externalImageCount += 1
          pushText(createImageLabel(alt), {
            ...style,
            link: style.link || normalizeMarkdownPdfLink(image.href),
          })
        }
        break
      }
      case 'br':
        inlines.push({ type: 'break' })
        break
      case 'html':
        if (/^<br\b/i.test((token as Tokens.Tag).text)) {
          inlines.push({ type: 'break' })
        } else {
          pushText(getHtmlImageLabel((token as Tokens.Tag).text))
        }
        break
      default:
        break
    }
  }

  return inlines
}

/** 沒有替代文字時也要讓讀者知道這裡原本有圖片。 */
function createImageLabel(alt: string): string {
  return alt.trim() ? `〔圖片：${alt.trim()}〕` : '〔圖片〕'
}

function getHtmlImageLabel(tag: string): string {
  if (!/^<img\b/i.test(tag)) {
    return ''
  }

  return createImageLabel(decodeEntities(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag)?.slice(1).find(Boolean) ?? ''))
}

/** 標題與表格儲存格不放圖片，內嵌圖片改以文字標示。 */
function toTextInlines(drafts: InlineDraft[], context: ParseContext): MarkdownPdfInline[] {
  return finishInlines(
    drafts.map((draft) => {
      if (draft.type !== 'image') {
        return draft
      }

      context.externalImageCount += 1
      return { type: 'text', style: PLAIN_STYLE, text: createImageLabel(draft.alt) }
    }),
  )
}

/** 段落中的內嵌圖片獨立成塊，前後文字各自成段。 */
function splitParagraph(drafts: InlineDraft[]): MarkdownPdfBlock[] {
  const blocks: MarkdownPdfBlock[] = []
  let current: MarkdownPdfInline[] = []
  const flush = () => {
    const content = finishInlines(current)
    if (content.length > 0) {
      blocks.push({ type: 'paragraph', content })
    }
    current = []
  }

  for (const draft of drafts) {
    if (draft.type === 'image') {
      flush()
      blocks.push(draft)
    } else {
      current.push(draft)
    }
  }
  flush()

  return blocks
}

/**
 * 處理原始碼中的換行（軟換行）：兩側都是全形字時直接相連，其他情況換成一個空格。
 * 同時去掉段落開頭與結尾的換行與空白；沒有可見文字時回傳空陣列。
 */
function finishInlines(inlines: MarkdownPdfInline[]): MarkdownPdfInline[] {
  const adjacentCharacter = (index: number, direction: -1 | 1): string => {
    const inline = inlines[index + direction]
    if (!inline || inline.type === 'break') return ''
    const characters = [...inline.text]
    return (direction === 1 ? characters[0] : characters[characters.length - 1]) ?? ''
  }

  const joined = inlines.map((inline, index): MarkdownPdfInline => {
    if (inline.type === 'break') return inline

    return {
      ...inline,
      text: inline.text.replace(/[ \t]*\n[ \t]*/g, (match, offset: number) => {
        const before = [...inline.text.slice(0, offset)].pop() ?? adjacentCharacter(index, -1)
        const after = [...inline.text.slice(offset + match.length)][0] ?? adjacentCharacter(index, 1)
        return isWideMarkdownPdfCharacter(before) && isWideMarkdownPdfCharacter(after) ? '' : ' '
      }),
    }
  })

  const isBlank = (inline: MarkdownPdfInline | undefined) =>
    inline !== undefined && (inline.type === 'break' || !inline.text.trim())
  while (isBlank(joined[0])) joined.shift()
  while (isBlank(joined[joined.length - 1])) joined.pop()

  const first = joined[0]
  if (first?.type === 'text') joined[0] = { ...first, text: first.text.trimStart() }
  const last = joined[joined.length - 1]
  if (last?.type === 'text') joined[joined.length - 1] = { ...last, text: last.text.trimEnd() }

  return joined.filter((inline) => inline.type === 'break' || inline.text)
}

function convertHtmlBlock(html: string): MarkdownPdfInline[] {
  const text = decodeEntities(
    html
      .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
      .replace(/<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, '')
      .replace(/<img\b[^>]*>/gi, getHtmlImageLabel)
      .replace(/<br\b[^>]*>|<\/(?:p|div|li|tr|h[1-6]|summary)\s*>/gi, '\n')
      .replace(/<[^>]*>/g, ''),
  )
  const lines = text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)

  return lines.flatMap((line, index): MarkdownPdfInline[] => [
    ...(index > 0 ? [{ type: 'break' } as const] : []),
    { type: 'text', style: PLAIN_STYLE, text: line },
  ])
}

function decodeEntities(text: string): string {
  return text.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (match, hex, decimal, name) => {
    if (name) {
      return NAMED_ENTITIES[name] ?? match
    }

    const codePoint = Number.parseInt(hex ?? decimal, hex ? 16 : 10)
    const isPrintable = codePoint >= 0x20 && codePoint <= 0x10ffff && !(codePoint >= 0xd800 && codePoint <= 0xdfff)
    return isPrintable ? String.fromCodePoint(codePoint) : ''
  })
}

function findTitle(blocks: MarkdownPdfBlock[]): string {
  const headings = blocks.filter((block) => block.type === 'heading')
  const heading = headings.find((block) => block.level === 1) ?? headings[0]

  return (
    heading?.content
      .map((inline) => (inline.type === 'text' ? inline.text : ' '))
      .join('')
      .replace(/\s+/g, ' ')
      .trim() ?? ''
  )
}
