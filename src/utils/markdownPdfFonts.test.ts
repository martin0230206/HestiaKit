import { describe, expect, it, vi } from 'vitest'
import {
  createMarkdownPdfFontLoader,
  createMarkdownPdfFontResolver,
  parseUnicodeRanges,
  splitMarkdownPdfGraphemes,
  type MarkdownPdfFontFace,
} from './markdownPdfFonts'

const SANS = { bold: false, family: 'sans' } as const
const ranges = {
  mono: { latin: 'U+0-7F' },
  sans: { '[0]': 'U+4E00-9FFF,U+FF0C', '[1]': 'U+41,U+2500', latin: 'U+0-FF' },
}

function createLoader(glyphs: Record<string, string>) {
  return vi.fn(async (id: string): Promise<MarkdownPdfFontFace> => ({
    bytes: new Uint8Array(),
    id,
    program: {
      glyphForCodePoint: () => ({ advanceWidth: 1000 }),
      hasGlyphForCodePoint: (codePoint) => (glyphs[id] ?? '').includes(String.fromCodePoint(codePoint)),
      unitsPerEm: 1000,
    },
  }))
}

describe('parseUnicodeRanges', () => {
  it('解析單一字元與範圍，略過無效項目', () => {
    expect(parseUnicodeRanges('U+41, U+4e00-9FFF,abc')).toEqual([[0x41, 0x41], [0x4e00, 0x9fff]])
  })
})

describe('splitMarkdownPdfGraphemes', () => {
  it('不拆開由多個 code point 組成的 emoji', () => {
    expect(splitMarkdownPdfGraphemes('a👨‍👩‍👧中')).toEqual(['a', '👨‍👩‍👧', '中'])
  })
})

describe('createMarkdownPdfFontResolver', () => {
  it('漢字優先使用完整繁中檔，缺字時才載入編號分片', async () => {
    const loadFont = createLoader({
      'noto-sans-tc-chinese-traditional-400-normal.woff': '中',
      'noto-sans-tc-0-400-normal.woff': '国，',
      'noto-sans-tc-latin-400-normal.woff': 'A',
    })
    const fonts = await createMarkdownPdfFontResolver(ranges, loadFont)([{ font: SANS, text: '中国，A' }])

    expect(fonts.resolve('中', SANS)?.id).toBe('noto-sans-tc-chinese-traditional-400-normal.woff')
    expect(fonts.resolve('国', SANS)?.id).toBe('noto-sans-tc-0-400-normal.woff')
    expect(fonts.resolve('，', SANS)?.id).toBe('noto-sans-tc-0-400-normal.woff')
    expect(fonts.resolve('A', SANS)?.id).toBe('noto-sans-tc-latin-400-normal.woff')
  })

  it('只載入用到的字型檔，並區分粗體與等寬字', async () => {
    const loadFont = createLoader({
      'noto-sans-mono-latin-400-normal.woff': 'A',
      'noto-sans-tc-latin-700-normal.woff': 'A',
    })
    const mono = { bold: false, family: 'mono' } as const
    const bold = { bold: true, family: 'sans' } as const
    const fonts = await createMarkdownPdfFontResolver(ranges, loadFont)([
      { font: mono, text: 'AA' },
      { font: bold, text: 'A' },
    ])

    expect(loadFont.mock.calls.map(([filename]) => filename).sort()).toEqual([
      'noto-sans-mono-latin-400-normal.woff',
      'noto-sans-tc-latin-700-normal.woff',
    ])
    expect(fonts.resolve('A', mono)?.id).toContain('mono')
    expect(fonts.resolve('A', bold)?.id).toContain('700')
  })

  it('沒有字型的字元與多字元字素回傳 null', async () => {
    const fonts = await createMarkdownPdfFontResolver(ranges, createLoader({}))([{ font: SANS, text: '😀👨‍👩‍👧A' }])

    expect(fonts.resolve('😀', SANS)).toBeNull()
    expect(fonts.resolve('👨‍👩‍👧', SANS)).toBeNull()
    expect(fonts.resolve('A', SANS)).toBeNull()
  })
})

describe('createMarkdownPdfFontLoader', () => {
  it('同一個檔案只讀取一次，失敗後可以重試', async () => {
    const program = { glyphForCodePoint: () => ({ advanceWidth: 1 }), hasGlyphForCodePoint: () => true, unitsPerEm: 1 }
    const readFont = vi.fn<(filename: string) => Promise<Uint8Array>>()
    readFont.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(new Uint8Array([1]))
    const loadFont = createMarkdownPdfFontLoader(readFont, () => program)

    await expect(loadFont('a.woff')).rejects.toThrow('offline')
    const [first, second] = await Promise.all([loadFont('a.woff'), loadFont('a.woff')])
    expect(first).toBe(second)
    expect(readFont).toHaveBeenCalledTimes(2)
  })
})
