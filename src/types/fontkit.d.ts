declare module 'fontkit' {
  /** fontkit 字型物件中，本專案會用到的部分。 */
  interface FontProgram {
    glyphForCodePoint(codePoint: number): { advanceWidth: number }
    hasGlyphForCodePoint(codePoint: number): boolean
    unitsPerEm: number
  }

  /** 解析 TTF、OTF 或 WOFF 字型；格式無法辨識時會拋出例外。 */
  export function create(buffer: Uint8Array): FontProgram
}
