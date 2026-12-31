import { describe, expect, it } from 'vitest'
import { createMarkdownPdfFilename } from './markdownPdfFilename'

describe('createMarkdownPdfFilename', () => {
  it('去除 Markdown 副檔名與不允許的字元', () => {
    expect(createMarkdownPdfFilename('README.md')).toBe('README.pdf')
    expect(createMarkdownPdfFilename('會議: 2026/12 <草稿>')).toBe('會議- 2026-12 -草稿.pdf')
    expect(createMarkdownPdfFilename(' .. ')).toBe('markdown.pdf')
    expect(createMarkdownPdfFilename('字'.repeat(200))).toBe(`${'字'.repeat(80)}.pdf`)
  })
})
