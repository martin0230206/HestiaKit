import { zlibSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { unwrapWoff } from './markdownPdfWoff'

/** 建立含一張壓縮表格與一張未壓縮表格的 WOFF。 */
function createWoff(compressedTable: Uint8Array, storedTable: Uint8Array): Uint8Array {
  const compressed = zlibSync(compressedTable)
  const bytes = new Uint8Array(84 + compressed.length + storedTable.length)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, 0x774f4646)
  view.setUint32(4, 0x00010000)
  view.setUint16(12, 2)
  const entries = [
    [0x676c7966, 84, compressed.length, compressedTable.length, 111],
    [0x68656164, 84 + compressed.length, storedTable.length, storedTable.length, 222],
  ]
  entries.forEach((entry, index) => entry.forEach((value, field) => view.setUint32(44 + index * 20 + field * 4, value)))
  bytes.set(compressed, 84)
  bytes.set(storedTable, 84 + compressed.length)

  return bytes
}

describe('unwrapWoff', () => {
  it('解開壓縮表格並依 sfnt 格式對齊', () => {
    const glyphs = new Uint8Array(1_001).fill(7)
    const head = Uint8Array.from([1, 2, 3])
    const output = unwrapWoff(createWoff(glyphs, head))
    const view = new DataView(output.buffer)

    expect(view.getUint32(0)).toBe(0x00010000)
    expect([4, 6, 8, 10].map((offset) => view.getUint16(offset))).toEqual([2, 32, 1, 0])
    expect([12, 16, 20, 24].map((offset) => view.getUint32(offset))).toEqual([0x676c7966, 111, 44, 1_001])
    expect([28, 32, 36, 40].map((offset) => view.getUint32(offset))).toEqual([0x68656164, 222, 1_048, 3])
    expect(output.slice(44, 1_045)).toEqual(glyphs)
    expect(output.slice(1_048, 1_051)).toEqual(head)
  })

  it('不是 WOFF 時原樣回傳，長度不符時拋出例外', () => {
    const ttf = new Uint8Array(100)
    expect(unwrapWoff(ttf)).toBe(ttf)

    const broken = createWoff(new Uint8Array(1_000), new Uint8Array(4))
    new DataView(broken.buffer).setUint32(44 + 12, 999)
    expect(() => unwrapWoff(broken)).toThrow()
  })
})
