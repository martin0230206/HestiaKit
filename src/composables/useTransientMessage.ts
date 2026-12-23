import { onScopeDispose, shallowRef, type ShallowRef } from 'vue'

/**
 * 暫時訊息的語氣，對應 `ToolStatus` 的 `tone`。
 */
export type TransientMessageTone = 'neutral' | 'success' | 'error'

/**
 * 短暫顯示在狀態區的訊息。
 */
export interface TransientMessage {
  tone: TransientMessageTone
  text: string
}

/**
 * 管理「已複製」這類短暫取代狀態文字的訊息。
 *
 * 只保存在記憶體，不寫入任何 storage；所屬的 effect scope 結束時會清掉計時器。
 *
 * @param defaultDuration 訊息顯示的毫秒數，預設 2400。
 * @returns `message` 為目前訊息（沒有時為 `null`）；`show` 顯示訊息並重新計時；`clear` 立即清除。
 */
export function useTransientMessage(defaultDuration = 2400): {
  message: ShallowRef<TransientMessage | null>
  show: (nextMessage: TransientMessage, duration?: number) => void
  clear: () => void
} {
  const message = shallowRef<TransientMessage | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined

  function clear() {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }

    message.value = null
  }

  function show(nextMessage: TransientMessage, duration = defaultDuration) {
    clear()
    message.value = nextMessage
    timer = setTimeout(clear, duration)
  }

  onScopeDispose(clear)

  return { message, show, clear }
}
