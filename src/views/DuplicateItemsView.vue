<script setup lang="ts">
import { computed, watch } from 'vue'
import { CheckIcon, ClipboardIcon } from '@lucide/vue'
import SwitchControl from '@/components/forms/SwitchControl.vue'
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
import { useDuplicateItems } from '@/composables/useDuplicateItems'
import { useTransientMessage } from '@/composables/useTransientMessage'

const {
  clearSource,
  copyOutput,
  copyState,
  ignoreCase,
  ignoreEmptyItems,
  loadSample,
  output,
  outputStats,
  source,
  sourceStats,
  stats,
  statusLabel,
  trimItems,
} = useDuplicateItems()

const { message: transientMessage, show: showTransientMessage, clear: clearTransientMessage } = useTransientMessage()

/** 輸入或選項改變時 composable 會把複製狀態重設為 idle；此時一併清掉暫時訊息，避免「已複製」蓋住新的狀態或錯誤。 */
watch(copyState, (state) => {
  if (state === 'idle') {
    clearTransientMessage()
  }
})

/**
 * 選項列的比對設定：每一項是畫布上的膠囊開關，`description` 作為滑鼠提示。
 */
const matchOptions = [
  { model: trimItems, label: '修剪前後空白', description: '移除每列前後空白再比對' },
  { model: ignoreEmptyItems, label: '忽略空白列', description: '空白項目不輸出' },
  { model: ignoreCase, label: '不分大小寫', description: 'Apple 與 apple 視為相同' },
]

/**
 * 結果島頁尾顯示的狀態：暫時訊息優先，否則顯示去重結果（等待輸入、沒有重複、已去除重複）。
 */
const status = computed<{ tone: ToolStatusTone; text: string }>(() => {
  if (transientMessage.value) {
    return transientMessage.value
  }

  return { tone: source.value ? 'success' : 'neutral', text: statusLabel.value }
})

/**
 * 複製去重結果，並在狀態區短暫顯示結果。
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
</script>

<template>
  <ToolPage title="去除重複項目" description="逐行比對清單，保留每個項目第一次出現的位置" fill>
    <template #options>
      <SwitchControl
        v-for="option in matchOptions"
        :key="option.label"
        v-model="option.model.value"
        variant="pill"
        :label="option.label"
        :description="option.description"
      />
    </template>

    <ToolSplit>
      <template #start>
        <ToolIsland title="項目清單">
          <template #actions>
            <Button variant="ghost" @click="loadSample">載入範例</Button>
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
            :class="[toolWellClass(), 'min-h-56 flex-1 resize-none field-sizing-fixed p-3 font-mono leading-relaxed md:min-h-[30svh] lg:min-h-48']"
            name="duplicate-items-source"
            placeholder="每行輸入一筆項目…"
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
            aria-label="輸入項目，每行一筆"
          />

          <template #footer>
            <ToolStats :items="[`${sourceStats.items} 項`, `${sourceStats.characters} 字元`]" />
          </template>
        </ToolIsland>
      </template>

      <template #end>
        <ToolIsland variant="result" title="唯一項目">
          <div class="relative flex min-h-56 flex-1 flex-col md:min-h-[30svh] lg:min-h-48">
            <Textarea
              :model-value="output"
              :class="[toolWellClass('result'), 'flex-1 resize-none field-sizing-fixed p-3 font-mono leading-relaxed']"
              name="duplicate-items-output"
              readonly
              spellcheck="false"
              aria-label="去重後項目"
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
                :stats="[
                  `${outputStats.items} 項`,
                  `重複 ${stats.duplicateItems}`,
                  `略過空白 ${stats.skippedEmptyItems}`,
                  `${outputStats.characters} 字元`,
                ]"
              />
              <template #actions>
                <Button size="lg" class="px-4" :disabled="!output" @click="handleCopy">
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
