import type { InjectionKey, Ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'

/**
 * 手機版面的媒體查詢。
 *
 * 必須與 `src/components/ui/sidebar/SidebarProvider.vue` 判斷 `isMobile` 的查詢一致，
 * 側欄才會在同一個寬度同時切換成抽屜、頂列與底部動作條。
 */
export const mobileViewportQuery = '(max-width: 768px)'

/**
 * 供應用程式頂列放置頁面動作的容器 id。
 *
 * 由 `AppTopBar` 輸出這個 id 的元素，`ToolPage` 在手機版面把頁面動作 Teleport 進去。
 */
export const appTopBarActionsId = 'app-topbar-actions'

/**
 * `AppLayout` 用來告知子頁面「應用程式頂列存在」的 injection key。
 *
 * `ToolPage` 只有在取得 `true` 時才會把頁面動作 Teleport 到頂列；
 * 單獨掛載（例如測試）時動作會留在頁內。
 */
export const appTopBarInjectionKey: InjectionKey<boolean> = Symbol('AppTopBar')

/**
 * 目前是否為手機版面（寬度 768px 以下）。
 *
 * @returns 會隨視窗寬度更新的 ref；瀏覽器不支援 `matchMedia` 時固定為 `false`。
 */
export function useIsMobileViewport(): Ref<boolean> {
  return useMediaQuery(mobileViewportQuery)
}
