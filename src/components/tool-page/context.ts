import type { ComputedRef, InjectionKey } from 'vue'

/**
 * 浮島的外觀變體。
 *
 * - `default`：一般浮島（卡片底色）。
 * - `result`：結果島（卡片底色混入主色並加淡主色描邊），每頁通常只有一張。
 */
export type ToolIslandVariant = 'default' | 'result'

/**
 * `ToolPage` 提供給子元件的版面資訊。
 */
export interface ToolPageContext {
  /** 桌面（lg 以上）是否讓內容填滿剩餘視窗高度。 */
  fill: ComputedRef<boolean>
  /** 目前是否為手機版面（寬度 768px 以下）。 */
  isMobile: ComputedRef<boolean>
  /** 手機底部浮動動作條容器的 CSS 選擇器，供 `ToolActionBar` Teleport 使用。 */
  actionBarSelector: string
  /**
   * 登記一個要顯示在手機浮動動作條的 `ToolActionBar`。
   *
   * @returns 取消登記的函式，元件卸載時必須呼叫。
   */
  registerActionBar: () => () => void
}

/** `ToolPage` 版面資訊的 injection key。 */
export const toolPageContextKey: InjectionKey<ToolPageContext> = Symbol('ToolPageContext')

/** `ToolIsland` 把自己的變體提供給內部 `ToolWell` 的 injection key。 */
export const toolIslandVariantKey: InjectionKey<ComputedRef<ToolIslandVariant>> = Symbol('ToolIslandVariant')

/**
 * 取得凹槽的樣式 class。
 *
 * 凹槽是淡底、無框的區塊，用於 textarea、輸入框、上傳區與唯讀輸出。
 * 這個函式讓 `Textarea`、`Input` 這類已有自己 template 的元件也能套用同一組樣式：
 * 會把元件原本的框線改為透明（保留聚焦時的框線與光暈），並移除陰影。
 *
 * @param variant 所在浮島的變體；結果島內的凹槽使用帶主色的底色。
 * @returns 可直接放進 `class` 的字串。
 */
export function toolWellClass(variant: ToolIslandVariant = 'default'): string {
  const tone =
    variant === 'result'
      ? 'bg-well-result dark:bg-well-result'
      : 'bg-muted dark:bg-muted'

  return `rounded-lg border-transparent shadow-none ${tone}`
}
