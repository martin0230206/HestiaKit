<script setup lang="ts">
import { computed, inject, provide, ref, useId } from 'vue'
import { useElementSize } from '@vueuse/core'
import { appTopBarActionsId, appTopBarInjectionKey, useIsMobileViewport } from '@/composables/useAppViewport'
import { toolPageContextKey } from './context'

/**
 * 工具頁的共用骨架：頁內標題、一行說明、頁面動作、選項列與浮島區。
 *
 * 版面行為：
 * - 桌面：標題列右側顯示 `actions`；`fill` 為 `true` 時（lg 以上）浮島區填滿剩餘視窗高度，
 *   內容太高時整頁會跟著變高並捲動。
 * - `lockHeight` 為 `true` 時（lg 以上）整頁高度鎖定為視窗高度（最小 40rem），不隨內容變高；
 *   浮島區的子元素請加 `lg:min-h-0`，並在內部自行捲動。標題、說明與選項列換行時會自動讓出高度。
 *   鎖定高度需要 `AppLayout` 提供的 `--app-content-inset`（內容區上下內距總和），未提供時以 3rem 計算。
 * - 手機（768px 以下）：標題改由應用程式頂列顯示（頁內 `h1` 只留給輔助科技），
 *   `actions` 會 Teleport 到頂列右側；頁面內的 `ToolActionBar` 會移到底部浮動動作條，
 *   並自動在頁面底部保留等高內距，避免遮住內容。
 *
 * 頁內 `h1` 可用程式聚焦（`tabindex="-1"`），供側欄搜尋跳頁後移動焦點。
 *
 * Slots：
 * - `actions`：頁面層級的次要動作（例如「紀錄」）。slot prop `compact` 在手機為 `true`，
 *   此時空間有限，建議改用只有圖示的按鈕並提供 `aria-label`。
 * - `options`：選項列（分段控制、開關等），直接浮在畫布上，不包卡片。
 * - 預設：浮島（`ToolIsland`）或 `ToolSplit`。
 */
const props = withDefaults(
  defineProps<{
    /** 頁內標題，會輸出為 `h1`。 */
    title: string
    /** 標題下方的一行淡色說明。 */
    description?: string
    /** 桌面（lg 以上）是否讓浮島區填滿剩餘視窗高度。內容較長、需要整頁捲動的頁面請維持 `false`。 */
    fill?: boolean
    /**
     * 桌面（lg 以上）是否把整頁高度鎖定為視窗高度，讓浮島在內部捲動（適合設定加預覽這類工作區版面）。
     * 可以動態切換，例如選好檔案後才鎖定。
     */
    lockHeight?: boolean
    /** 是否取消最大寬度限制（適合編輯器、預覽這類需要寬版面的頁面）。 */
    wide?: boolean
  }>(),
  {
    description: undefined,
    fill: false,
    lockHeight: false,
    wide: false,
  },
)

const isMobile = useIsMobileViewport()
const hasAppTopBar = inject(appTopBarInjectionKey, false)
const actionBarId = `tool-page-action-bar-${useId()}`
const actionBarElement = ref<HTMLElement | null>(null)
const actionBarCount = ref(0)
const { height: actionBarHeight } = useElementSize(actionBarElement, undefined, { box: 'border-box' })

const showActionBar = computed(() => isMobile.value && actionBarCount.value > 0)
const teleportActionsToTopBar = computed(() => isMobile.value && hasAppTopBar)

/** 浮動動作條顯示時，頁面底部要保留的內距（動作條高度加上與內容的間距）。 */
const bottomPadding = computed(() =>
  showActionBar.value ? `calc(${Math.ceil(actionBarHeight.value)}px + 1.5rem + env(safe-area-inset-bottom, 0px))` : undefined,
)

provide(toolPageContextKey, {
  fill: computed(() => props.fill || props.lockHeight),
  isMobile: computed(() => isMobile.value),
  actionBarSelector: `#${actionBarId}`,
  registerActionBar() {
    actionBarCount.value += 1

    return () => {
      actionBarCount.value -= 1
    }
  },
})
</script>

<template>
  <section
    class="mx-auto flex w-full min-w-0 flex-1 flex-col gap-4"
    :class="[
      wide ? '' : 'max-w-7xl',
      lockHeight ? 'lg:h-[calc(100svh-var(--app-content-inset,3rem))] lg:min-h-[40rem] lg:flex-none' : '',
    ]"
    :style="{ paddingBottom: bottomPadding }"
  >
    <header class="flex min-w-0 items-start justify-between gap-4">
      <div class="min-w-0 space-y-1">
        <h1
          tabindex="-1"
          class="rounded-sm text-xl font-semibold text-balance text-card-foreground outline-none"
          :class="isMobile ? 'sr-only' : ''"
        >
          {{ title }}
        </h1>
        <p v-if="description" class="text-sm text-pretty text-muted-foreground">{{ description }}</p>
      </div>

      <div v-if="$slots.actions" class="flex shrink-0 items-center gap-2">
        <Teleport defer :to="`#${appTopBarActionsId}`" :disabled="!teleportActionsToTopBar">
          <slot name="actions" :compact="isMobile" />
        </Teleport>
      </div>
    </header>

    <div v-if="$slots.options" class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-3">
      <slot name="options" />
    </div>

    <div class="flex min-w-0 flex-col gap-4" :class="lockHeight ? 'lg:min-h-0 lg:flex-1' : fill ? 'lg:flex-1' : ''">
      <slot />
    </div>

    <div
      v-show="showActionBar"
      :id="actionBarId"
      ref="actionBarElement"
      class="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] z-30 flex min-h-13 items-center rounded-2xl bg-card py-2 pr-2 pl-4 text-card-foreground shadow-lg ring-1 ring-foreground/10"
    ></div>
  </section>
</template>
