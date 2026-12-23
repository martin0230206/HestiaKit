import { describe, expect, it } from 'vitest'
import { filterToolsByLabel, groupToolsByCategory, normalizeToolQuery } from './toolSearch'

const categories = [
  { id: 'encoding', label: '編碼與雜湊' },
  { id: 'data-text', label: '資料與文字' },
  { id: 'pdf', label: 'PDF 工具' },
]

const tools = [
  { name: 'base64', label: 'Base64', categoryId: 'encoding' },
  { name: 'md5', label: 'MD5', categoryId: 'encoding' },
  { name: 'json-editor', label: 'JSON 編輯器', categoryId: 'data-text' },
  { name: 'pdf-watermark', label: 'PDF 增加浮水印', categoryId: 'pdf' },
]

describe('normalizeToolQuery', () => {
  it('去除前後空白並轉成小寫', () => {
    expect(normalizeToolQuery('  JSON  ')).toBe('json')
    expect(normalizeToolQuery('   ')).toBe('')
  })
})

describe('filterToolsByLabel', () => {
  it('空白搜尋回傳全部工具，且不回傳同一個陣列', () => {
    const result = filterToolsByLabel(tools, '  ')

    expect(result).toEqual(tools)
    expect(result).not.toBe(tools)
  })

  it('比對標籤時不分大小寫', () => {
    expect(filterToolsByLabel(tools, 'md').map((tool) => tool.name)).toEqual(['md5'])
    expect(filterToolsByLabel(tools, 'BASE').map((tool) => tool.name)).toEqual(['base64'])
    expect(filterToolsByLabel(tools, 'pdf').map((tool) => tool.name)).toEqual(['pdf-watermark'])
  })

  it('可以比對中文標籤並保留原本順序', () => {
    expect(filterToolsByLabel(tools, '編輯').map((tool) => tool.name)).toEqual(['json-editor'])
    expect(filterToolsByLabel(tools, '5').map((tool) => tool.name)).toEqual(['md5'])
    expect(filterToolsByLabel(tools, 'd').map((tool) => tool.name)).toEqual(['md5', 'pdf-watermark'])
  })

  it('沒有符合的工具時回傳空陣列', () => {
    expect(filterToolsByLabel(tools, '不存在的工具')).toEqual([])
  })
})

describe('groupToolsByCategory', () => {
  it('沒有搜尋字串時依分類順序列出所有工具', () => {
    const groups = groupToolsByCategory(categories, tools)

    expect(groups.map((group) => group.category.id)).toEqual(['encoding', 'data-text', 'pdf'])
    expect(groups[0].tools.map((tool) => tool.name)).toEqual(['base64', 'md5'])
  })

  it('略過沒有符合工具的分類', () => {
    const groups = groupToolsByCategory(categories, tools, 'json')

    expect(groups).toHaveLength(1)
    expect(groups[0].category.id).toBe('data-text')
    expect(groups[0].tools.map((tool) => tool.name)).toEqual(['json-editor'])
  })

  it('完全沒有符合時回傳空陣列', () => {
    expect(groupToolsByCategory(categories, tools, 'zzz')).toEqual([])
  })

  it('略過原本就沒有工具的分類', () => {
    const groups = groupToolsByCategory([...categories, { id: 'security', label: '安全工具' }], tools)

    expect(groups.map((group) => group.category.id)).not.toContain('security')
  })
})
