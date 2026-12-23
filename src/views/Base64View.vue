<script setup lang="ts">
import { computed } from 'vue'
import { ArrowDownUpIcon, ArrowLeftRightIcon, CheckIcon, CircleHelpIcon, ClipboardIcon, SaveIcon } from '@lucide/vue'
import Base64HistoryDrawer from '@/components/base64/Base64HistoryDrawer.vue'
import SegmentedControl from '@/components/forms/SegmentedControl.vue'
import {
  ToolActionBar,
  ToolIsland,
  ToolPage,
  ToolSplit,
  ToolStats,
  ToolStatus,
  toolWellClass,
  type ToolStatusTone,
} from '@/components/tool-page'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useBase64 } from '@/composables/useBase64'
import { useTransientMessage, type TransientMessage } from '@/composables/useTransientMessage'

const {
  alphabet,
  base64AlphabetOptions,
  base64OperationOptions,
  clearHistory,
  clearSource,
  copyOutput,
  copyState,
  deleteHistoryRecord,
  history,
  historyState,
  isValid,
  issue,
  loadHistoryRecord,
  operation,
  output,
  outputStats,
  saveHistoryRecord,
  source,
  sourceStats,
  swapInputOutput,
} = useBase64()

const { message: transientMessage, show: showTransientMessage } = useTransientMessage()

/** 「記錄本次」各種結果對應的暫時訊息。 */
const historyMessages: Record<Exclude<typeof historyState.value, 'idle'>, TransientMessage> = {
  saved: { tone: 'success', text: '已加入紀錄' },
  duplicate: { tone: 'success', text: '已移到紀錄最上方' },
  empty: { tone: 'error', text: '沒有可記錄的內容' },
  invalid: { tone: 'error', text: '請先修正輸入內容' },
}

const canUseOutput = computed(() => Boolean(output.value) && isValid.value)

/**
 * 結果島頁尾顯示的狀態：暫時訊息優先，其次是輸入的有效性。
 */
const status = computed<{ tone: ToolStatusTone; text: string }>(() => {
  if (transientMessage.value) {
    return transientMessage.value
  }

  if (!isValid.value) {
    return { tone: 'error', text: issue.value || '無法轉換' }
  }

  return source.value ? { tone: 'success', text: '可轉換' } : { tone: 'neutral', text: '等待輸入' }
})

/**
 * 複製輸出，並在狀態區短暫顯示結果。
 * 剪貼簿無法使用時顯示較久的錯誤訊息，提示改用手動選取。
 */
async function handleCopy() {
  await copyOutput()

  if (copyState.value === 'copied') {
    showTransientMessage({ tone: 'success', text: '已複製' })
  } else if (copyState.value === 'failed') {
    showTransientMessage({ tone: 'error', text: '無法存取剪貼簿，請手動選取輸出內容複製' }, 6000)
  }
}

/** 把目前的轉換加入紀錄，並在狀態區短暫顯示結果。 */
function handleSave() {
  saveHistoryRecord()

  if (historyState.value !== 'idle') {
    showTransientMessage(historyMessages[historyState.value])
  }
}
</script>

<template>
  <ToolPage title="Base64 編碼／解碼" description="即時轉換標準或 URL-safe Base64" fill>
    <template #actions="{ compact }">
      <Button
        variant="outline"
        :size="compact ? 'icon-lg' : 'lg'"
        :class="compact ? '' : 'px-3'"
        :disabled="!isValid"
        :aria-label="compact ? '記錄本次' : undefined"
        @click="handleSave"
      >
        <SaveIcon aria-hidden="true" />
        <span v-if="!compact">記錄本次</span>
      </Button>
      <Base64HistoryDrawer
        :history="history"
        :compact="compact"
        @clear="clearHistory"
        @delete="deleteHistoryRecord"
        @load="loadHistoryRecord"
      />
    </template>

    <template #options>
      <SegmentedControl v-model="operation" label="操作" :options="base64OperationOptions" hide-label fit />
      <div class="flex items-center gap-1">
        <SegmentedControl v-model="alphabet" label="格式" :options="base64AlphabetOptions" hide-label fit />
        <Tooltip>
          <TooltipTrigger as-child>
            <Button variant="ghost" size="icon-lg" class="text-muted-foreground max-[768px]:size-10" aria-label="格式說明">
              <CircleHelpIcon aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent class="max-w-72 leading-relaxed">
            標準格式適合一般資料交換；URL-safe 會以 - 和 _ 取代 + 和 /，並省略尾端 =。
          </TooltipContent>
        </Tooltip>
      </div>
    </template>

    <ToolSplit>
      <template #start>
        <ToolIsland title="輸入">
          <template #actions>
            <Button
              variant="ghost"
              class="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/15"
              :disabled="!source"
              @click="clearSource"
            >
              清空
            </Button>
          </template>

          <Textarea
            v-model="source"
            :class="[toolWellClass(), 'min-h-40 flex-1 resize-none field-sizing-fixed p-3 font-mono leading-relaxed md:min-h-[30svh] lg:min-h-48']"
            name="base64-source"
            placeholder="輸入或貼上要轉換的文字…"
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
            aria-label="Base64 輸入內容"
            :aria-invalid="!isValid || undefined"
          />

          <template #footer>
            <ToolStats :items="[`${sourceStats.characters} 字元`, `${sourceStats.bytes} 位元組`]" />
          </template>
        </ToolIsland>
      </template>

      <template #divider>
        <Button
          variant="outline"
          size="icon-lg"
          class="bg-card shadow-island max-[768px]:size-10 dark:bg-card"
          aria-label="交換輸入與輸出"
          title="交換輸入與輸出"
          :disabled="!canUseOutput"
          @click="swapInputOutput"
        >
          <ArrowLeftRightIcon class="hidden lg:block" aria-hidden="true" />
          <ArrowDownUpIcon class="lg:hidden" aria-hidden="true" />
        </Button>
      </template>

      <template #end>
        <ToolIsland variant="result" title="輸出">
          <div class="relative flex min-h-40 flex-1 flex-col md:min-h-[30svh] lg:min-h-48">
            <Textarea
              :model-value="output"
              :class="[toolWellClass('result'), 'flex-1 resize-none field-sizing-fixed p-3 font-mono leading-relaxed']"
              name="base64-output"
              readonly
              spellcheck="false"
              aria-label="Base64 輸出內容"
            />
            <p
              v-if="!output"
              class="pointer-events-none absolute inset-0 grid place-items-center px-4 text-center text-sm text-muted-foreground"
              aria-hidden="true"
            >
              結果會顯示在這裡
            </p>
          </div>

          <template #footer>
            <ToolActionBar>
              <ToolStatus
                :tone="status.tone"
                :text="status.text"
                :stats="[`${outputStats.characters} 字元`, `${outputStats.bytes} 位元組`]"
              />
              <template #actions>
                <Button size="lg" class="px-4" :disabled="!canUseOutput" @click="handleCopy">
                  <CheckIcon v-if="transientMessage?.text === '已複製'" aria-hidden="true" />
                  <ClipboardIcon v-else aria-hidden="true" />
                  複製
                </Button>
              </template>
            </ToolActionBar>
          </template>
        </ToolIsland>
      </template>
    </ToolSplit>
  </ToolPage>
</template>
