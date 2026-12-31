/**
 * 產生下載檔名。獨立成檔，讓頁面不必載入 Markdown 解析器。
 *
 * @param name 匯入的檔名或文件標題；去除 Markdown 副檔名與檔案系統不允許的字元，最多保留 80 個字元。
 * @returns 以 `.pdf` 結尾的檔名；沒有可用字元時為 `markdown.pdf`。
 */
export function createMarkdownPdfFilename(name: string): string {
  const sanitized = [
    ...name
      .replace(/\.(?:md|markdown|mdown|txt)$/i, '')
      .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-')
      .replace(/\s+/g, ' ')
      .replace(/-+/g, '-'),
  ]
    .slice(0, 80)
    .join('')
    .replace(/^[ .-]+|[ .-]+$/g, '')

  return `${sanitized || 'markdown'}.pdf`
}
