<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { CheckIcon, ChevronDownIcon, ClipboardIcon, PlusIcon, RefreshCwIcon, RotateCcwIcon } from '@lucide/vue'
import RangeControl from '@/components/forms/RangeControl.vue'
import SegmentedControl from '@/components/forms/SegmentedControl.vue'
import SwitchControl from '@/components/forms/SwitchControl.vue'
import { ToolActionBar, ToolIsland, ToolPage, ToolStatus, ToolWell, toolWellClass, type ToolStatusTone } from '@/components/tool-page'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { usePasswordGenerator } from '@/composables/usePasswordGenerator'
import { useTransientMessage } from '@/composables/useTransientMessage'

/**
 * 密碼產生器頁面：上方是顯示密碼的結果島（強度、重新產生、複製），下方是設定島。
 *
 * 手機版面結果島會黏在頂列下方，調整設定時仍看得到結果；
 * 動作列則由 `ToolActionBar` 移到底部浮動動作條。
 * 「自訂符號」的展開狀態寫入 localStorage（`hestiakit-password-generator-symbol-picker-open`），
 * storage 不可用時略過。
 */

const {
  addCustomSymbols,
  clearSymbols,
  copyPassword,
  copyState,
  displayPassword,
  generatePassword,
  generatedPassword,
  includeLowercase,
  includeNumbers,
  includeSymbols,
  includeUppercase,
  mode,
  modeOptions,
  pinLength,
  randomLength,
  resetSettings,
  selectAllSymbols,
  selectedSymbols,
  strength,
  strengthLabel,
  symbolOptions,
} = usePasswordGenerator()

const { message: transientMessage, show: showTransientMessage, clear: clearTransientMessage } = useTransientMessage()

/** 各強度等級在四格量表中亮起的格數。 */
const strengthLevels: Record<typeof strength.value, number> = {
  Weak: 1,
  Good: 2,
  Strong: 3,
  Excellent: 4,
}

/** 目前密碼在四格量表中亮起的格數；沒有密碼時為 0。 */
const strengthLevel = computed(() => (generatedPassword.value ? strengthLevels[strength.value] : 0))

/**
 * 動作列左側顯示的狀態：暫時訊息（已複製、複製失敗）優先，
 * 否則顯示密碼強度；無法產生密碼時提示尚未產生。
 */
const status = computed<{ tone: ToolStatusTone; text: string }>(() => {
  if (transientMessage.value) {
    return transientMessage.value
  }

  if (!generatedPassword.value) {
    return { tone: 'neutral', text: '尚未產生密碼' }
  }

  return {
    tone: strengthLevel.value >= 3 ? 'success' : 'neutral',
    text: `強度：${strengthLabel.value}`,
  }
})

const symbolPickerStorageKey = 'hestiakit-password-generator-symbol-picker-open'
const isSymbolPickerOpen = ref(readStoredSymbolPickerState())
const customSymbolInput = ref('')
const customSymbolFeedback = ref('')
const passwordElement = ref<HTMLElement | null>(null)
const passwordFontSize = ref('')
let passwordResizeObserver: ResizeObserver | undefined
let passwordFitFrame = 0

/**
 * 讀取「自訂符號」上次是否展開。
 *
 * @returns 是否展開；storage 不可用時為 `false`。
 */
function readStoredSymbolPickerState() {
  try {
    return window.localStorage.getItem(symbolPickerStorageKey) === 'true'
  } catch {
    return false
  }
}

/**
 * 縮小密碼字級讓整串密碼維持在同一行。
 * 先還原成樣式表的字級再量測，超出寬度時依比例縮小，最小不低於 `--password-min-font-size`。
 */
async function fitPasswordToLine() {
  const element = passwordElement.value

  if (!element || !generatedPassword.value) {
    passwordFontSize.value = ''
    return
  }

  passwordFontSize.value = ''
  await nextTick()
  const availableWidth = element.clientWidth

  if (!availableWidth) return

  const computedStyle = window.getComputedStyle(element)
  const maxFontSize = Number.parseFloat(computedStyle.fontSize)
  const minFontSize = Number.parseFloat(computedStyle.getPropertyValue('--password-min-font-size')) || 12
  const overflowRatio = availableWidth / element.scrollWidth

  passwordFontSize.value =
    overflowRatio < 1 ? `${Math.max(minFontSize, maxFontSize * overflowRatio * 0.98).toFixed(2)}px` : ''
}

/** 在下一個動畫影格重新計算密碼字級，連續觸發時只執行最後一次。 */
function schedulePasswordFit() {
  window.cancelAnimationFrame(passwordFitFrame)
  passwordFitFrame = window.requestAnimationFrame(() => void fitPasswordToLine())
}

/**
 * 把輸入框內的符號加入可選清單並選取，接著清空輸入框，
 * 並在表單下方顯示加入結果。
 */
function addCustomSymbolOptions() {
  const input = customSymbolInput.value

  if (!input.trim()) {
    customSymbolFeedback.value = ''
    return
  }

  const selectedCount = selectedSymbols.value.length
  const addedSymbols = addCustomSymbols(input)
  const selectedExistingSymbol = selectedSymbols.value.length > selectedCount
  customSymbolInput.value = ''

  if (addedSymbols.length) {
    customSymbolFeedback.value = `已加入 ${addedSymbols.join(' ')}`
    return
  }

  customSymbolFeedback.value = selectedExistingSymbol ? '已選取既有符號' : '沒有可加入的新符號'
}

/**
 * 選取或取消選取單一符號。
 *
 * @param symbol 要切換的符號。
 * @param checked Checkbox 發出的新狀態；只有 `true` 視為選取。
 */
function setSymbolSelected(symbol: string, checked: boolean | 'indeterminate') {
  if (checked === true && !selectedSymbols.value.includes(symbol)) {
    selectedSymbols.value = [...selectedSymbols.value, symbol]
  } else if (checked !== true) {
    selectedSymbols.value = selectedSymbols.value.filter((item) => item !== symbol)
  }
}

/** 還原所有設定為預設值，並收合自訂符號、清空輸入與提示。 */
function resetPasswordGeneratorSettings() {
  resetSettings()
  clearTransientMessage()
  isSymbolPickerOpen.value = false
  customSymbolInput.value = ''
  customSymbolFeedback.value = ''
}

/**
 * 複製密碼，並在狀態區短暫顯示結果。
 * 剪貼簿無法使用時顯示較久的錯誤訊息，提示改用手動選取。
 */
async function handleCopy() {
  await copyPassword()

  if (copyState.value === 'copied') {
    showTransientMessage({ tone: 'success', text: '已複製' })
  } else if (copyState.value === 'failed') {
    showTransientMessage({ tone: 'error', text: '無法存取剪貼簿，請手動選取密碼複製' }, 6000)
  }
}

watch(displayPassword, schedulePasswordFit, { flush: 'post' })
// 密碼換新後，「已複製」不再對應畫面上的密碼。
watch(generatedPassword, clearTransientMessage)
watch(isSymbolPickerOpen, (isOpen) => {
  try {
    window.localStorage.setItem(symbolPickerStorageKey, String(isOpen))
  } catch {
    // Storage can be unavailable in private or restricted browser contexts.
  }
})

onMounted(() => {
  schedulePasswordFit()
  if (passwordElement.value) {
    passwordResizeObserver = new ResizeObserver(schedulePasswordFit)
    passwordResizeObserver.observe(passwordElement.value)
  }
})

onBeforeUnmount(() => {
  window.cancelAnimationFrame(passwordFitFrame)
  passwordResizeObserver?.disconnect()
})
</script>

<template>
  <ToolPage title="密碼產生器" description="使用瀏覽器安全亂數產生密碼或 PIN">
    <ToolIsland variant="result" aria-label="產生結果" class="max-md:sticky max-md:top-15 max-md:z-10">
      <p
        ref="passwordElement"
        class="max-w-full overflow-hidden py-1 font-mono text-2xl font-semibold whitespace-nowrap text-card-foreground select-all sm:text-3xl"
        :class="{ 'font-sans text-base font-normal whitespace-normal text-destructive select-auto sm:text-base': !generatedPassword }"
        :style="{ '--password-min-font-size': '12px', fontSize: passwordFontSize }"
        translate="no"
      >
        {{ displayPassword }}
      </p>

      <template #footer>
        <ToolActionBar>
          <ToolStatus :tone="status.tone" :text="status.text" :hide-indicator="!transientMessage && strengthLevel > 0">
            <template v-if="!transientMessage && strengthLevel > 0" #stats>
              <span class="flex gap-1" aria-hidden="true">
                <span
                  v-for="level in 4"
                  :key="level"
                  class="h-1.5 w-5 rounded-full transition-colors duration-150 motion-reduce:transition-none"
                  :class="level <= strengthLevel ? 'bg-success' : 'bg-foreground/15'"
                ></span>
              </span>
            </template>
          </ToolStatus>
          <template #actions="{ compact }">
            <Button
              variant="outline"
              :size="compact ? 'icon-lg' : 'lg'"
              :class="compact ? '' : 'px-3'"
              :aria-label="compact ? '重新產生' : undefined"
              @click="generatePassword"
            >
              <RefreshCwIcon aria-hidden="true" />
              <span v-if="!compact">重新產生</span>
            </Button>
            <Button size="lg" class="px-4" :disabled="!generatedPassword" @click="handleCopy">
              <CheckIcon v-if="transientMessage?.text === '已複製'" aria-hidden="true" />
              <ClipboardIcon v-else aria-hidden="true" />
              複製
            </Button>
          </template>
        </ToolActionBar>
      </template>
    </ToolIsland>

    <ToolIsland title="設定">
      <template #actions>
        <Button variant="ghost" @click="resetPasswordGeneratorSettings">
          <RotateCcwIcon aria-hidden="true" />
          重置
        </Button>
      </template>

      <div class="grid gap-x-6 gap-y-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-end">
        <SegmentedControl v-model="mode" label="密碼類型" :options="modeOptions" hide-label fit />
        <RangeControl
          v-if="mode === 'random'"
          v-model="randomLength"
          label="長度"
          :min="8"
          :max="64"
          suffix=" 字元"
        />
        <RangeControl v-else v-model="pinLength" label="PIN 長度" :min="4" :max="12" suffix=" 位" />
      </div>

      <template v-if="mode === 'random'">
        <div class="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <SwitchControl v-model="includeUppercase" label="大寫字母" />
          <SwitchControl v-model="includeLowercase" label="小寫字母" />
          <SwitchControl v-model="includeNumbers" label="數字" />
          <SwitchControl
            v-model="includeSymbols"
            label="符號"
            :description="selectedSymbols.length ? `已選 ${selectedSymbols.length} 個` : '未選擇符號'"
          />
        </div>

        <Collapsible v-if="includeSymbols" v-model:open="isSymbolPickerOpen" class="grid gap-2">
          <CollapsibleTrigger as-child>
            <Button variant="ghost" class="-ml-2.5 w-fit max-md:h-10">
              自訂符號
              <ChevronDownIcon
                class="transition-transform duration-150 motion-reduce:transition-none"
                :class="{ 'rotate-180': isSymbolPickerOpen }"
                aria-hidden="true"
              />
            </Button>
          </CollapsibleTrigger>

          <CollapsibleContent>
            <ToolWell class="grid gap-4 p-4">
              <form
                class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:gap-x-4"
                @submit.prevent="addCustomSymbolOptions"
              >
                <div class="grid gap-2">
                  <label class="text-sm font-medium" for="custom-symbol-input">加入符號</label>
                  <div class="flex gap-2">
                    <Input
                      id="custom-symbol-input"
                      v-model="customSymbolInput"
                      :class="[toolWellClass(), 'h-9 bg-card font-mono dark:bg-card']"
                      name="custom-symbols"
                      type="text"
                      inputmode="text"
                      autocomplete="off"
                      spellcheck="false"
                      maxlength="32"
                      placeholder="例如 & / \ |…"
                      aria-describedby="custom-symbol-feedback"
                    />
                    <Button type="submit" variant="outline" size="lg" class="px-3">
                      <PlusIcon aria-hidden="true" />
                      加入
                    </Button>
                  </div>
                </div>
                <div class="flex gap-1 sm:justify-end">
                  <Button type="button" variant="ghost" size="lg" @click="selectAllSymbols">全選</Button>
                  <Button type="button" variant="ghost" size="lg" @click="clearSymbols">全部取消</Button>
                </div>
                <p
                  id="custom-symbol-feedback"
                  class="text-xs text-muted-foreground empty:hidden sm:col-span-2"
                  role="status"
                  aria-live="polite"
                >{{ customSymbolFeedback }}</p>
              </form>

              <div class="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-2" role="group" aria-label="可用符號">
                <label
                  v-for="symbol in symbolOptions"
                  :key="symbol"
                  class="flex h-10 cursor-pointer items-center justify-center rounded-lg font-mono text-sm transition-colors duration-150 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 motion-reduce:transition-none"
                  :class="
                    selectedSymbols.includes(symbol)
                      ? 'bg-card font-semibold text-card-foreground ring-1 ring-primary/60'
                      : 'text-muted-foreground/70 ring-1 ring-foreground/10 hover:text-foreground'
                  "
                >
                  <Checkbox
                    class="sr-only"
                    :aria-label="`符號 ${symbol}`"
                    :model-value="selectedSymbols.includes(symbol)"
                    @update:model-value="setSymbolSelected(symbol, $event)"
                  />
                  <span aria-hidden="true" translate="no">{{ symbol }}</span>
                </label>
              </div>
            </ToolWell>
          </CollapsibleContent>
        </Collapsible>
      </template>
    </ToolIsland>
  </ToolPage>
</template>
