/**
 * 可被搜尋的工具最小形狀：只需要顯示用的標籤與所屬分類。
 */
export interface SearchableTool {
  label: string
  categoryId: string
}

/**
 * 可被分組的分類最小形狀。
 */
export interface SearchableCategory {
  id: string
}

/**
 * 分類與其底下符合條件的工具。
 */
export interface ToolGroup<TCategory, TTool> {
  category: TCategory
  tools: TTool[]
}

/**
 * 正規化搜尋字串：去除前後空白並轉成小寫，讓比對不分大小寫。
 *
 * @param query 使用者輸入的搜尋字串。
 * @returns 正規化後的字串；只有空白時回傳空字串。
 */
export function normalizeToolQuery(query: string): string {
  return query.trim().toLocaleLowerCase()
}

/**
 * 依標籤過濾工具，不分大小寫，保留原本的順序。
 *
 * @param tools 要過濾的工具清單。
 * @param query 搜尋字串；空白或只有空白時回傳全部工具。
 * @returns 標籤包含搜尋字串的工具（新陣列，不會修改傳入的清單）。
 */
export function filterToolsByLabel<TTool extends SearchableTool>(tools: readonly TTool[], query: string): TTool[] {
  const normalizedQuery = normalizeToolQuery(query)

  if (!normalizedQuery) {
    return [...tools]
  }

  return tools.filter((tool) => tool.label.toLocaleLowerCase().includes(normalizedQuery))
}

/**
 * 依分類順序把過濾後的工具分組，並略過沒有任何符合工具的分類。
 *
 * @param categories 分類清單，回傳結果沿用這個順序。
 * @param tools 要分組的工具清單。
 * @param query 搜尋字串；空白時每個有工具的分類都會出現。
 * @returns 只包含至少一個符合工具的分類群組；完全沒有符合時回傳空陣列。
 */
export function groupToolsByCategory<TCategory extends SearchableCategory, TTool extends SearchableTool>(
  categories: readonly TCategory[],
  tools: readonly TTool[],
  query = '',
): Array<ToolGroup<TCategory, TTool>> {
  const matchedTools = filterToolsByLabel(tools, query)

  return categories
    .map((category) => ({
      category,
      tools: matchedTools.filter((tool) => tool.categoryId === category.id),
    }))
    .filter((group) => group.tools.length > 0)
}
