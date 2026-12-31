import * as fontkit from 'fontkit'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it, vi } from 'vitest'
import monoRanges from '@fontsource/noto-sans-mono/unicode.json'
import sansRanges from '@fontsource/noto-sans-tc/unicode.json'
import { createMarkdownPdfFontLoader } from './markdownPdfFonts'
import type { MarkdownPdfPageOptions } from './markdownPdfLayout'
import {
  MARKDOWN_PDF_MAX_CHARACTERS,
  createMarkdownPdf,
  mapMarkdownPdfError,
  type MarkdownPdfResources,
} from './markdownPdfWriter'

const ONE_PIXEL_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const options: MarkdownPdfPageOptions = { margin: 'standard', pageNumbers: true, paper: 'a4', textSize: 'standard' }

const fontFiles = import.meta.glob<string>(
  [
    '/node_modules/@fontsource/noto-sans-tc/files/*-{400,700}-normal.woff',
    '/node_modules/@fontsource/noto-sans-mono/files/*-{400,700}-normal.woff',
  ],
  { import: 'default', query: '?inline' },
)

function decodeBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0))
}

const loadFont = createMarkdownPdfFontLoader(async (filename) => {
  const key = Object.keys(fontFiles).find((path) => path.endsWith(`/${filename}`))
  if (!key) throw new Error(`找不到字型 ${filename}`)
  return decodeBase64((await fontFiles[key]()).split(',')[1])
}, fontkit.create)
const resources: MarkdownPdfResources = { fontRanges: { mono: monoRanges, sans: sansRanges }, loadFont }

async function readPdf(bytes: Uint8Array) {
  const task = getDocument({ data: bytes.slice(), useSystemFonts: false })
  const pdf = await task.promise
  const pages = await Promise.all(
    Array.from({ length: pdf.numPages }, async (_, index) => {
      const page = await pdf.getPage(index + 1)
      const content = await page.getTextContent()
      return {
        annotations: await page.getAnnotations(),
        text: content.items.map((item) => ('str' in item ? item.str : '')).join(''),
      }
    }),
  )
  const metadata = await pdf.getMetadata()
  await task.destroy()

  return { pages, title: (metadata.info as { Title?: string }).Title }
}

describe('createMarkdownPdf', () => {
  it('輸出可擷取中英文、粗體與程式碼文字的 PDF', async () => {
    const result = await createMarkdownPdf(
      {
        options,
        source: '# 專案說明\n\n隱私優先的 **瀏覽器工具箱**，支援「中文標點」與 *italic*。\n\n```\nconst 名稱 = 1\n├── src\n```',
      },
      resources,
    )
    const { pages, title } = await readPdf(result.bytes)
    const text = pages[0].text.replace(/\s/g, '')

    expect(result).toMatchObject({ omittedImageCount: 0, pageCount: 1, substitutedCharacterCount: 0, title: '專案說明' })
    expect(title).toBe('專案說明')
    expect(text).toContain('隱私優先的瀏覽器工具箱，支援「中文標點」與italic。')
    expect(text).toContain('const名稱=1')
    expect(text).toContain('├──src')
    expect(text).toContain('1/1')
  })

  it('只嵌入用到的字形，輸出檔遠小於字型檔', async () => {
    const { bytes } = await createMarkdownPdf({ options, source: '繁體中文與 English' }, resources)

    expect(bytes.length).toBeLessThan(60_000)
  })

  it('寫入可點擊的連結', async () => {
    const { bytes } = await createMarkdownPdf(
      { options, source: '[說明](https://example.com/a_(b)?q=中)' },
      resources,
    )
    const { pages } = await readPdf(bytes)

    expect(pages[0].annotations).toHaveLength(1)
    expect(pages[0].annotations[0]).toMatchObject({ subtype: 'Link', url: 'https://example.com/a_(b)?q=%E4%B8%AD' })
  })

  it('字型沒有的字元交給繪製器，同一字元只繪製一次', async () => {
    const rasterizer = {
      measure: vi.fn(() => 1.2),
      render: vi.fn(async () => decodeBase64(ONE_PIXEL_PNG)),
    }
    const result = await createMarkdownPdf({ options, source: '完成 🎉🎉 한' }, { ...resources, rasterizer })

    expect(result.substitutedCharacterCount).toBe(2)
    expect(rasterizer.render).toHaveBeenCalledTimes(2)
    await expect(createMarkdownPdf({ options, source: '🎉' }, resources)).resolves.toMatchObject({ pageCount: 1 })
  })

  it('嵌入 data URI 圖片，並計入無法嵌入的圖片', async () => {
    const result = await createMarkdownPdf(
      {
        options,
        source: `![好](data:image/png;base64,${ONE_PIXEL_PNG})\n\n![壞](data:image/png;base64,AAAA)\n\n![外](https://example.com/a.png)`,
      },
      resources,
    )
    const { pages } = await readPdf(result.bytes)

    expect(result.omittedImageCount).toBe(2)
    expect(pages[0].text).toContain('〔圖片：壞〕')
    expect(pages[0].text).toContain('〔圖片：外〕')
  })

  it('回報空白、過長與字型載入失敗', async () => {
    await expect(createMarkdownPdf({ options, source: ' \n' }, resources)).rejects.toMatchObject({ code: 'EMPTY' })
    await expect(
      createMarkdownPdf({ options, source: 'a'.repeat(MARKDOWN_PDF_MAX_CHARACTERS + 1) }, resources),
    ).rejects.toMatchObject({ code: 'TOO_LONG' })
    await expect(
      createMarkdownPdf({ options, source: '字' }, { ...resources, loadFont: () => Promise.reject(new Error('404')) }),
    ).rejects.toMatchObject({ code: 'FONT_UNAVAILABLE' })
    expect(mapMarkdownPdfError(new Error('x')).code).toBe('UNKNOWN')
  })

  it('字數上限不計入內嵌圖片', async () => {
    const source = `內文 ![大圖](data:image/png;base64,${'A'.repeat(MARKDOWN_PDF_MAX_CHARACTERS)})`

    await expect(createMarkdownPdf({ options, source }, resources)).resolves.toMatchObject({ omittedImageCount: 1 })
  })
})
