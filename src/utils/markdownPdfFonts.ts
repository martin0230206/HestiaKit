import { unwrapWoff } from './markdownPdfWoff'

/** PDF 內文使用的字型樣式；字型沒有斜體，斜體由寫入端以傾斜呈現。 */
export interface MarkdownPdfFontStyle {
  bold: boolean
  family: 'mono' | 'sans'
}

/** fontkit 字型物件中，本工具會用到的部分。 */
export interface MarkdownPdfFontProgram {
  glyphForCodePoint(codePoint: number): { advanceWidth: number }
  hasGlyphForCodePoint(codePoint: number): boolean
  unitsPerEm: number
}

/** 已載入的字型檔。 */
export interface MarkdownPdfFontFace {
  bytes: Uint8Array
  /** 字型檔名，同時作為識別碼。 */
  id: string
  program: MarkdownPdfFontProgram
}

/** 各字型的 Unicode 範圍表，格式與 Fontsource 的 `unicode.json` 相同。 */
export interface MarkdownPdfFontRanges {
  mono: Record<string, string>
  sans: Record<string, string>
}

/** 依檔名載入字型檔；同一個檔名應回傳快取的結果。 */
export type MarkdownPdfFontLoader = (filename: string) => Promise<MarkdownPdfFontFace>

/** 一組需要排版的文字與其字型樣式。 */
export interface MarkdownPdfFontRequest {
  font: MarkdownPdfFontStyle
  text: string
}

/** 已備妥的字型集合。 */
export interface MarkdownPdfFontSet {
  /**
   * 取得可以顯示這個字素的字型。
   *
   * @returns 沒有任何字型可以顯示時為 `null`，例如 emoji 與由多個字元組成的字素。
   */
  resolve(grapheme: string, font: MarkdownPdfFontStyle): MarkdownPdfFontFace | null
}

type CodePointRange = readonly [start: number, end: number]

interface FontSubset {
  name: string
  ranges: CodePointRange[]
}

/** Fontsource 的完整繁中檔：常用漢字集中在一個檔案，可以大幅減少 PDF 內嵌的字型數。 */
const FULL_CHINESE_SUBSET = 'chinese-traditional'
const GRAPHEME_SEGMENTER =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' }) : undefined

/**
 * 把文字切成字素；瀏覽器不支援 `Intl.Segmenter` 時改以 code point 切分。
 *
 * @param text 任意文字。
 */
export function splitMarkdownPdfGraphemes(text: string): string[] {
  return GRAPHEME_SEGMENTER
    ? Array.from(GRAPHEME_SEGMENTER.segment(text), ({ segment }) => segment)
    : [...text]
}

/**
 * 解析 CSS `unicode-range` 字串。
 *
 * @param value 例如 `U+0-FF,U+4E00`。
 * @returns 起訖 code point（含）；無法解析的項目會略過。
 */
export function parseUnicodeRanges(value: string): CodePointRange[] {
  return value.split(',').flatMap((item) => {
    const match = /^\s*U\+([\da-f]+)(?:-([\da-f]+))?\s*$/i.exec(item)
    if (!match) return []

    const start = Number.parseInt(match[1], 16)
    return [[start, match[2] ? Number.parseInt(match[2], 16) : start] as const]
  })
}

/**
 * 建立會快取結果的字型載入器；同一個檔案只讀取與解析一次，失敗的檔案下次會重試。
 *
 * @param readFont 依檔名讀取字型檔內容，可以是 WOFF 1.0、TTF 或 OTF。
 * @param parseFont 解析字型檔；收到的一律是未壓縮的 TTF 或 OTF。
 */
export function createMarkdownPdfFontLoader(
  readFont: (filename: string) => Promise<Uint8Array>,
  parseFont: (bytes: Uint8Array) => MarkdownPdfFontProgram,
): MarkdownPdfFontLoader {
  const faces = new Map<string, Promise<MarkdownPdfFontFace>>()

  return (filename) => {
    let face = faces.get(filename)
    if (!face) {
      face = readFont(filename).then((file) => {
        const bytes = unwrapWoff(file)
        return { bytes, id: filename, program: parseFont(bytes) }
      })
      face.catch(() => faces.delete(filename))
      faces.set(filename, face)
    }

    return face
  }
}

/**
 * 建立字型解析器：判斷文字需要哪些字型檔、只載入用到的檔案，並為每個字元選定字型。
 *
 * 每個字元依序嘗試：等寬字型（僅程式碼）、完整繁中檔（僅漢字）、具名子集、編號分片。
 *
 * @param ranges 各字型的 Unicode 範圍表。
 * @param loadFont 字型載入函式；載入失敗時錯誤會原樣拋出。
 * @returns 接受需要排版的文字，回傳已備妥字型的函式。
 */
export function createMarkdownPdfFontResolver(
  ranges: MarkdownPdfFontRanges,
  loadFont: MarkdownPdfFontLoader,
): (requests: MarkdownPdfFontRequest[]) => Promise<MarkdownPdfFontSet> {
  const sansSubsets = createSubsets(ranges.sans)
  const monoSubsets = createSubsets(ranges.mono)

  function getCandidates(codePoint: number, font: MarkdownPdfFontStyle): string[] {
    const weight = font.bold ? 700 : 400
    const covering = (subsets: FontSubset[]) =>
      subsets
        .filter((subset) => subset.ranges.some(([start, end]) => codePoint >= start && codePoint <= end))
        .map((subset) => subset.name)
    const isHan = codePoint >= 0x4e00 && codePoint <= 0x9fff
    const mono = font.family === 'mono' ? covering(monoSubsets) : []
    const sans = [...(isHan ? [FULL_CHINESE_SUBSET] : []), ...covering(sansSubsets)]

    return [
      ...mono.map((name) => `noto-sans-mono-${name}-${weight}-normal.woff`),
      ...sans.map((name) => `noto-sans-tc-${name}-${weight}-normal.woff`),
    ]
  }

  return async (requests) => {
    const faces = new Map<string, MarkdownPdfFontFace | null>()
    let pending: Array<{ candidates: string[]; codePoint: number; key: string }> = []

    for (const { font, text } of requests) {
      for (const grapheme of new Set(splitMarkdownPdfGraphemes(text))) {
        const key = createFaceKey(grapheme, font)
        if (faces.has(key)) continue

        faces.set(key, null)
        const codePoint = getSingleCodePoint(grapheme)
        if (codePoint !== null) {
          pending.push({ candidates: getCandidates(codePoint, font), codePoint, key })
        }
      }
    }

    // 範圍表可能列出字型實際沒有的字元，因此逐輪嘗試下一個候選檔，每一輪只載入需要的檔案。
    while (pending.length > 0) {
      const filenames = [...new Set(pending.flatMap(({ candidates }) => candidates.slice(0, 1)))]
      const loaded = new Map(
        await Promise.all(filenames.map(async (filename) => [filename, await loadFont(filename)] as const)),
      )

      pending = pending.flatMap(({ candidates, codePoint, key }) => {
        const face = loaded.get(candidates[0])
        if (!face) return []
        if (!face.program.hasGlyphForCodePoint(codePoint)) {
          return [{ candidates: candidates.slice(1), codePoint, key }]
        }

        faces.set(key, face)
        return []
      })
    }

    return {
      resolve: (grapheme, font) => faces.get(createFaceKey(grapheme, font)) ?? null,
    }
  }
}

function createSubsets(ranges: Record<string, string>): FontSubset[] {
  const subsets = Object.entries(ranges).map(([name, value]) => ({
    name: name.replace(/^\[|\]$/g, ''),
    ranges: parseUnicodeRanges(value),
  }))
  const isNumbered = ({ name }: FontSubset) => /^\d+$/.test(name)

  // 具名子集（latin 等）優先，讓英數與標點集中在同一個字型。
  return [...subsets.filter((subset) => !isNumbered(subset)), ...subsets.filter(isNumbered)]
}

function createFaceKey(grapheme: string, font: MarkdownPdfFontStyle): string {
  return `${font.family}:${font.bold ? 'bold' : 'regular'}:${grapheme}`
}

function getSingleCodePoint(grapheme: string): number | null {
  const codePoint = grapheme.codePointAt(0)
  return codePoint !== undefined && String.fromCodePoint(codePoint) === grapheme ? codePoint : null
}
