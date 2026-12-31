import { unzlibSync } from 'fflate'

const WOFF_SIGNATURE = 0x774f4646
const WOFF_HEADER_SIZE = 44
const WOFF_ENTRY_SIZE = 20
const SFNT_HEADER_SIZE = 12
const SFNT_ENTRY_SIZE = 16

/**
 * 把 WOFF 1.0 字型還原成未壓縮的 TTF／OTF。
 *
 * fontkit 讀取 WOFF 時，每取一個字形都會重新解壓整張字形表；先還原可以把中文文件的轉換時間縮短數十倍。
 *
 * @param bytes 字型檔內容。
 * @returns 還原後的字型；不是 WOFF 1.0 時原樣回傳。
 * @throws 壓縮資料損壞時，或表格長度與檔頭記載不符時。
 */
export function unwrapWoff(bytes: Uint8Array): Uint8Array {
  const input = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.byteLength < WOFF_HEADER_SIZE || input.getUint32(0) !== WOFF_SIGNATURE) {
    return bytes
  }

  const tableCount = input.getUint16(12)
  const tables = Array.from({ length: tableCount }, (_, index) => {
    const entry = WOFF_HEADER_SIZE + index * WOFF_ENTRY_SIZE
    const offset = input.getUint32(entry + 4)
    const compressedLength = input.getUint32(entry + 8)
    const length = input.getUint32(entry + 12)
    const stored = bytes.subarray(offset, offset + compressedLength)
    // 規格規定：壓縮後沒有變小的表格會直接存放原始資料。
    const data = compressedLength < length ? unzlibSync(stored) : stored
    if (data.byteLength !== length) {
      throw new Error('WOFF 字型表格長度不符。')
    }

    return { checksum: input.getUint32(entry + 16), data, tag: input.getUint32(entry) }
  })

  const directorySize = SFNT_HEADER_SIZE + tableCount * SFNT_ENTRY_SIZE
  const output = new Uint8Array(
    tables.reduce((size, { data }) => size + alignToFourBytes(data.byteLength), directorySize),
  )
  const view = new DataView(output.buffer)
  const entrySelector = Math.floor(Math.log2(tableCount))
  const searchRange = 2 ** entrySelector * SFNT_ENTRY_SIZE
  view.setUint32(0, input.getUint32(4))
  view.setUint16(4, tableCount)
  view.setUint16(6, searchRange)
  view.setUint16(8, entrySelector)
  view.setUint16(10, tableCount * SFNT_ENTRY_SIZE - searchRange)

  let offset = directorySize
  tables.forEach(({ checksum, data, tag }, index) => {
    const entry = SFNT_HEADER_SIZE + index * SFNT_ENTRY_SIZE
    view.setUint32(entry, tag)
    view.setUint32(entry + 4, checksum)
    view.setUint32(entry + 8, offset)
    view.setUint32(entry + 12, data.byteLength)
    output.set(data, offset)
    offset += alignToFourBytes(data.byteLength)
  })

  return output
}

function alignToFourBytes(length: number): number {
  return (length + 3) & ~3
}
