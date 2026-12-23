<script setup lang="ts">
import { computed, watch } from 'vue'
import { CheckIcon, ClipboardIcon } from '@lucide/vue'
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
import { useJsonMarkdownTable } from '@/composables/useJsonMarkdownTable'
import { useTransientMessage } from '@/composables/useTransientMessage'

const {
  clearSource,
  copyOutput,
  copyState,
  inputStats,
  isValid,
  issue,
  loadSample,
  mode,
  modeOptions,
  output,
  outputStats,
  source,
  statusLabel,
  tableStats,
} = useJsonMarkdownTable()

const { message: transientMessage, show: showTransientMessage, clear: clearTransientMessage } = useTransientMessage()

/** 輸入或選項改變時 composable 會把複製狀態重設為 idle；此時一併清掉暫時訊息，避免「已複製」蓋住新的狀態或錯誤。 */
watch(copyState, (state) => {
  if (state === 'idle') {
    clearTransientMessage()
  }
})

const hasSource = computed(() => Boolean(source.value.trim()))
const canUseOutput = computed(() => Boolean(output.value) && isValid.value)

/**
 * 錯誤訊息：解析器有回報位置時，在訊息前加上「第 N 行，第 N 欄」。
 */
const issueText = computed(() => {
  if (!issue.value) {
    return ''
  }

  const { column, line, message } = issue.value

  return line && column ? `第 ${line} 行，第 ${column} 欄：${message}` : message
})

/**
 * 結果島頁尾顯示的狀態：暫時訊息優先，其次是等待輸入、轉換錯誤與轉換成功。
 */
const status = computed<{ tone: ToolStatusTone; text: string }>(() => {
  if (transientMessage.value) {
    return transientMessage.value
  }

  if (!hasSource.value) {
    return { tone: 'neutral', text: statusLabel.value }
  }

  return isValid.value
    ? { tone: 'success', text: statusLabel.value }
    : { tone: 'error', text: issueText.value || statusLabel.value }
})

/**
 * 複製 Markdown 表格，並在狀態區短暫顯示結果。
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
  <ToolPage title="JSON 轉 Markdown 表格" description="把物件或物件陣列轉成可貼進文件的 Markdown 表格" fill>
    <template #options>
      <SegmentedControl v-model="mode" label="轉換模式" :options="modeOptions" hide-label fit />
    </template>

    <ToolSplit>
      <template #start>
        <ToolIsland title="JSON">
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
            name="json-markdown-table-source"
            placeholder="貼上物件或物件陣列的 JSON…"
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
            aria-label="JSON 輸入內容"
            :aria-invalid="(hasSource && !isValid) || undefined"
          />

          <template #footer>
            <ToolStats :items="[`${inputStats.lines} 行`, `${inputStats.characters} 字元`]" />
          </template>
        </ToolIsland>
      </template>

      <template #end>
        <ToolIsland variant="result" title="Markdown 表格">
          <div class="relative flex min-h-56 flex-1 flex-col md:min-h-[30svh] lg:min-h-48">
            <Textarea
              :model-value="output"
              :class="[toolWellClass('result'), 'flex-1 resize-none field-sizing-fixed p-3 font-mono leading-relaxed']"
              name="json-markdown-table-output"
              readonly
              wrap="off"
              spellcheck="false"
              aria-label="Markdown 表格輸出內容"
            />
            <p
              v-if="!output"
              class="pointer-events-none absolute inset-0 grid place-items-center px-4 text-center text-sm text-muted-foreground"
              aria-hidden="true"
            >
              {{ hasSource ? '修正 JSON 後會顯示表格' : '結果會顯示在這裡' }}
            </p>
          </div>

          <template #footer>
            <ToolActionBar>
              <ToolStatus
                :tone="status.tone"
                :text="status.text"
                :stats="[`${tableStats.columns} 欄`, `${tableStats.rows} 列`, `${outputStats.characters} 字元`]"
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
