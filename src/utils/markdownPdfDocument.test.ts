import { describe, expect, it } from 'vitest'
import {
  normalizeMarkdownPdfLink,
  parseMarkdownPdfDocument,
  type MarkdownPdfBlock,
  type MarkdownPdfInline,
} from './markdownPdfDocument'

function toText(inlines: MarkdownPdfInline[]): string {
  return inlines.map((inline) => (inline.type === 'text' ? inline.text : '\n')).join('')
}

function getParagraphText(source: string): string {
  const [block] = parseMarkdownPdfDocument(source).blocks
  return block?.type === 'paragraph' ? toText(block.content) : ''
}

describe('parseMarkdownPdfDocument', () => {
  it('保留標題、清單、引用、程式碼、分隔線與表格的結構', () => {
    const { blocks, title } = parseMarkdownPdfDocument(
      [
        '## 小節',
        '# 主標題 `v1`',
        '3. 甲\n4. 乙\n   - 丙',
        '> 引用',
        '```ts\nconst a = 1\n```',
        '---',
        '| 名稱 | 數量 |\n| :-: | --: |\n| 蘋果 | 3 |',
      ].join('\n\n'),
    )

    expect(blocks.map((block) => block.type)).toEqual([
      'heading', 'heading', 'list', 'quote', 'code', 'rule', 'table',
    ])
    expect(title).toBe('主標題 v1')
    const list = blocks[2] as Extract<MarkdownPdfBlock, { type: 'list' }>
    expect(list).toMatchObject({ ordered: true, start: 3 })
    expect(list.items[1].blocks.map((block) => block.type)).toEqual(['paragraph', 'list'])
    const table = blocks[6] as Extract<MarkdownPdfBlock, { type: 'table' }>
    expect(table.alignments).toEqual(['center', 'right'])
    expect(table.rows.map((row) => row.map(toText))).toEqual([['蘋果', '3']])
  })

  it('記錄巢狀的行內樣式，並解碼 HTML 實體但不更動行內程式碼', () => {
    const [block] = parseMarkdownPdfDocument('**粗 *斜*** ~~刪~~ `a&amp;b` A&amp;B &#x4E2D;')
      .blocks as Array<Extract<MarkdownPdfBlock, { type: 'paragraph' }>>
    const runs = block.content.filter((inline) => inline.type === 'text')

    expect(runs.find((run) => run.text === '斜')?.style).toMatchObject({ bold: true, italic: true })
    expect(runs.find((run) => run.text === '刪')?.style.strike).toBe(true)
    expect(runs.find((run) => run.style.code)?.text).toBe('a&amp;b')
    expect(toText(block.content)).toContain('A&B 中')
  })

  it('待辦清單標出完成狀態，不留下方括號文字', () => {
    const [list] = parseMarkdownPdfDocument('- [x] 完成\n- [ ] 未完成\n- 一般')
      .blocks as Array<Extract<MarkdownPdfBlock, { type: 'list' }>>

    expect(list.items.map((item) => item.checked)).toEqual([true, false, undefined])
    expect(list.items.map(({ blocks: [item] }) => (item.type === 'paragraph' ? toText(item.content) : ''))).toEqual([
      '完成', '未完成', '一般',
    ])
  })

  it('軟換行在中文之間直接相連，其他情況換成空格', () => {
    expect(getParagraphText('第一行\n第二行')).toBe('第一行第二行')
    expect(getParagraphText('第一行\n**第二行**')).toBe('第一行第二行')
    expect(getParagraphText('first\nsecond')).toBe('first second')
    expect(getParagraphText('中文\nEnglish')).toBe('中文 English')
    expect(getParagraphText('第一行  \n第二行<br>第三行')).toBe('第一行\n第二行\n第三行')
  })

  it('只嵌入 PNG 與 JPEG data URI，外部圖片改以文字標示並計數', () => {
    const { blocks, externalImageCount } = parseMarkdownPdfDocument(
      '前 ![內嵌](data:image/png;base64,AAAA) 後 ![外部](https://example.com/a.png) ![](./b.png)',
    )

    expect(blocks.map((block) => block.type)).toEqual(['paragraph', 'image', 'paragraph'])
    expect(externalImageCount).toBe(2)
    const last = blocks[2] as Extract<MarkdownPdfBlock, { type: 'paragraph' }>
    expect(toText(last.content)).toBe('後 〔圖片：外部〕 〔圖片〕')
    expect(last.content.find((inline) => inline.type === 'text' && inline.text.includes('外部'))).toMatchObject({
      style: { link: 'https://example.com/a.png' },
    })
  })

  it('原始 HTML 只留下文字，不包含腳本與註解', () => {
    expect(getParagraphText('<div onclick="x()"><p>甲</p><script>alert(1)</script><p>乙</p><!-- 註解 --></div>')).toBe(
      '甲\n乙',
    )
    expect(getParagraphText('按 <kbd>Ctrl</kbd> 鍵')).toBe('按 Ctrl 鍵')
  })

  it('略過 YAML front matter，但保留一般分隔線', () => {
    expect(getParagraphText('---\ntitle: 測試\ntags:\n  - a\n---\n內文')).toBe('內文')
    expect(parseMarkdownPdfDocument('---\n\n內文').blocks.map((block) => block.type)).toEqual(['rule', 'paragraph'])
  })

  it('沒有可見內容時回傳空的區塊', () => {
    expect(parseMarkdownPdfDocument(' \n\n<!-- 只有註解 -->\n')).toEqual({ blocks: [], externalImageCount: 0, title: '' })
  })
})

describe('normalizeMarkdownPdfLink', () => {
  it('只接受 http、https 與 mailto', () => {
    expect(normalizeMarkdownPdfLink('https://example.com/中文')).toBe('https://example.com/%E4%B8%AD%E6%96%87')
    expect(normalizeMarkdownPdfLink('mailto:a@example.com')).toBe('mailto:a@example.com')
    expect(normalizeMarkdownPdfLink('javascript:alert(1)')).toBe('')
    expect(normalizeMarkdownPdfLink('file:///C:/a.txt')).toBe('')
    expect(normalizeMarkdownPdfLink('#section')).toBe('')
    expect(normalizeMarkdownPdfLink('./readme.md')).toBe('')
  })
})
