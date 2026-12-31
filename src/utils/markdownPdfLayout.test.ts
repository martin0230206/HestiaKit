import { describe, expect, it } from 'vitest'
import { isWideMarkdownPdfCharacter, parseMarkdownPdfDocument } from './markdownPdfDocument'
import type { MarkdownPdfFontStyle } from './markdownPdfFonts'
import {
  MARKDOWN_PDF_COLORS,
  MarkdownPdfPageLimitError,
  layoutMarkdownPdf,
  type MarkdownPdfCommand,
  type MarkdownPdfPageOptions,
  type MarkdownPdfSize,
} from './markdownPdfLayout'

type CommandOf<T extends MarkdownPdfCommand['type']> = Extract<MarkdownPdfCommand, { type: T }>

const defaultOptions: MarkdownPdfPageOptions = {
  margin: 'standard',
  pageNumbers: false,
  paper: 'a4',
  textSize: 'standard',
}
const PNG_SOURCE = 'data:image/png;base64,AAAA'

/** 固定字寬：全形 1em、等寬 0.6em、其他 0.5em。 */
function measure(grapheme: string, font: MarkdownPdfFontStyle): number {
  if (isWideMarkdownPdfCharacter(grapheme)) return 1
  return font.family === 'mono' ? 0.6 : 0.5
}

function layout(
  source: string,
  options: Partial<MarkdownPdfPageOptions> = {},
  images = new Map<string, MarkdownPdfSize>(),
) {
  return layoutMarkdownPdf({
    blocks: parseMarkdownPdfDocument(source).blocks,
    images,
    measure,
    options: { ...defaultOptions, ...options },
  })
}

function select<T extends MarkdownPdfCommand['type']>(commands: MarkdownPdfCommand[], type: T): Array<CommandOf<T>> {
  return commands.filter((command): command is CommandOf<T> => command.type === type)
}

/** 依基線位置把文字指令組回一行一行的文字。 */
function getLines(commands: MarkdownPdfCommand[]): string[] {
  const lines = new Map<number, string>()
  for (const { text, y } of select(commands, 'text')) {
    const key = Math.round(y * 10)
    lines.set(key, (lines.get(key) ?? '') + text)
  }
  return [...lines.entries()].sort(([a], [b]) => a - b).map(([, text]) => text)
}

describe('layoutMarkdownPdf', () => {
  it('依紙張設定決定頁面尺寸，並可加上頁碼', () => {
    expect(layout('內文').pageSize).toEqual({ height: 841.89, width: 595.28 })
    const result = layout('內文', { pageNumbers: true, paper: 'letter' })
    expect(result.pageSize).toEqual({ height: 792, width: 612 })
    expect(getLines(result.pages[0])).toEqual(['內文', '1 / 1'])
  })

  it('所有文字都留在邊界內，且斷行不遺失內容', () => {
    const source = '中文與 English 混排的段落，會依照可用寬度自動換行。'.repeat(30)
    const { pages, pageSize } = layout(source)

    expect(getLines(pages[0]).join('').replace(/ /g, '')).toBe(source.replace(/ /g, ''))
    for (const command of select(pages[0], 'text')) {
      const width = [...command.text].reduce((total, text) => total + measure(text, command.font), 0) * command.size
      expect(command.x).toBeGreaterThanOrEqual(56)
      expect(command.x + width).toBeLessThanOrEqual(pageSize.width - 56 + 0.1)
    }
  })

  it('句讀不出現在行首，開頭括號不留在行尾', () => {
    for (let length = 38; length <= 50; length += 1) {
      const lines = getLines(layout(`${'字'.repeat(length)}，「測試」。${'字'.repeat(40)}`).pages[0])
      expect(lines.length).toBeGreaterThan(1)
      expect(lines.some((line) => /^[，。」]/.test(line) || line.endsWith('「'))).toBe(false)
    }
  })

  it('英文單字不拆開，只有一行放不下的長字才拆', () => {
    const words = getLines(layout('international '.repeat(30)).pages[0]).flatMap((line) => line.trim().split(' '))
    expect(new Set(words)).toEqual(new Set(['international']))
    expect(getLines(layout('x'.repeat(200)).pages[0]).join('')).toBe('x'.repeat(200))
  })

  it('長文件會分頁，內容順序不變且不超出下邊界', () => {
    const paragraphs = Array.from({ length: 80 }, (_, index) => `第 ${index + 1} 段`)
    const { pages, pageSize } = layout(paragraphs.join('\n\n'))

    expect(pages.length).toBeGreaterThan(1)
    expect(pages.flatMap(getLines)).toEqual(paragraphs)
    for (const command of pages.flatMap((page) => select(page, 'text'))) {
      expect(command.y).toBeLessThanOrEqual(pageSize.height - 56)
    }
  })

  it('標題不會獨自留在頁尾', () => {
    for (let count = 20; count <= 32; count += 1) {
      const source = [...Array.from({ length: count }, () => '內文'), '## 標題', '標題後的內文'].join('\n\n')
      const page = layout(source).pages.map(getLines).find((lines) => lines.includes('標題'))
      expect(page).toContain('標題後的內文')
    }
  })

  it('程式碼保留縮排與空白，全形字佔兩格', () => {
    const { pages } = layout('```\n  a b\n\t中c\n```')
    const texts = select(pages[0], 'text')
    const cellWidth = texts[0].size * 0.6

    expect(texts.map((command) => command.text)).toEqual(['  a b', '中', 'c'])
    expect(texts[2].x - texts[0].x).toBeCloseTo(cellWidth * 6)
    expect(select(pages[0], 'rect')).toHaveLength(1)
  })

  it('程式碼跨頁時每頁各有底色，且底色畫在文字之前', () => {
    const { pages } = layout(`\`\`\`\n${Array.from({ length: 120 }, (_, index) => `line ${index}`).join('\n')}\n\`\`\``)

    expect(pages.length).toBeGreaterThan(1)
    for (const page of pages) {
      expect(page[0]).toMatchObject({ type: 'rect', color: MARKDOWN_PDF_COLORS.codeBackground })
      expect(select(page, 'rect')).toHaveLength(1)
      const [{ height, y }] = select(page, 'rect')
      for (const text of select(page, 'text')) {
        expect(text.y).toBeGreaterThan(y)
        expect(text.y).toBeLessThan(y + height)
      }
    }
  })

  it('清單符號與項目第一行對齊，待辦項目使用核取方塊', () => {
    const { pages } = layout('1. 甲\n2. 乙\n   - 丙\n\n- [x] 丁')

    expect(getLines(pages[0])).toEqual(['1.甲', '2.乙', '•丙', '丁'].map((line) => line.replace('•', '–')))
    expect(select(pages[0], 'checkbox')).toMatchObject([{ checked: true }])
  })

  it('空白清單項目仍會畫出符號', () => {
    expect(getLines(layout('- 甲\n-\n- 乙').pages[0])).toEqual(['•甲', '•', '•乙'])
  })

  it('表格跨頁時重複表頭', () => {
    const rows = Array.from({ length: 80 }, (_, index) => `| 項目${index} | ${index} |`)
    const { pages } = layout(['| 名稱 | 數量 |', '| --- | ---: |', ...rows].join('\n'))

    expect(pages.length).toBeGreaterThan(1)
    for (const page of pages) {
      expect(getLines(page)[0]).toBe('名稱數量')
    }
    expect(pages.flatMap(getLines).filter((line) => line.startsWith('項目'))).toHaveLength(80)
  })

  it('欄位很多或內容很長的表格仍留在頁面寬度內', () => {
    const cells = Array.from({ length: 12 }, (_, index) => `很長的欄位內容${index}`)
    const { pages, pageSize } = layout([cells, cells.map(() => '---'), cells].map((row) => `| ${row.join(' | ')} |`).join('\n'))

    for (const line of select(pages[0], 'line')) {
      expect(line.x2).toBeLessThanOrEqual(pageSize.width - 56 + 0.1)
    }
  })

  it('比一頁還高的表格列會拆到多頁，不遺失內容', () => {
    const text = '字'.repeat(4_000)
    const { pages } = layout(`| 欄 |\n| --- |\n| ${text} |`)

    expect(pages.length).toBeGreaterThan(1)
    expect(pages.flatMap(getLines).filter((line) => line !== '欄').join('')).toBe(text)
  })

  it('連結輸出可點擊範圍，不安全的連結只留下文字', () => {
    const { pages } = layout('[官網](https://example.com) [腳本](javascript:alert(1))')

    expect(select(pages[0], 'link').map((command) => command.url)).toEqual(['https://example.com/'])
    expect(getLines(pages[0])).toEqual(['官網 腳本'])
  })

  it('圖片依比例縮到內容寬度，無法嵌入時改為文字', () => {
    const images = new Map([[PNG_SOURCE, { height: 1_000, width: 2_000 }]])
    const [image] = select(layout(`![圖](${PNG_SOURCE})`, {}, images).pages[0], 'image')

    expect(image.width).toBeCloseTo(595.28 - 112)
    expect(image.height).toBeCloseTo(image.width / 2)
    expect(getLines(layout(`![圖](${PNG_SOURCE})`).pages[0])).toEqual(['〔圖片：圖〕'])
  })

  it('超過頁數上限時停止', () => {
    expect(() => layout(`\`\`\`\n${'\n'.repeat(60_000)}\n\`\`\``)).toThrow(MarkdownPdfPageLimitError)
  })
})
