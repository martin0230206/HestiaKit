<script setup lang="ts">
import { computed, watch } from 'vue'
import { CheckIcon, ClipboardIcon } from '@lucide/vue'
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
import { useClipboardMarkdown, type ClipboardMarkdownPasteState } from '@/composables/useClipboardMarkdown'
import { useTransientMessage } from '@/composables/useTransientMessage'

const {
  clearSource,
  copyOutput,
  copyState,
  handleManualInput,
  handlePaste,
  inputMode,
  inputStats,
  isValid,
  issue,
  loadSample,
  output,
  outputStats,
  pasteState,
  source,
  statusLabel,
} = useClipboardMarkdown()

const { message: transientMessage, show: showTransientMessage, clear: clearTransientMessage } = useTransientMessage()

/** 輸入或選項改變時 composable 會把複製狀態重設為 idle；此時一併清掉暫時訊息，避免「已複製」蓋住新的狀態或錯誤。 */
watch(copyState, (state) => {
  if (state === 'idle') {
    clearTransientMessage()
  }
})

/** 最近一次輸入來源的顯示名稱。 */
const pasteStateLabels: Record<ClipboardMarkdownPasteState, string> = {
  idle: '手動',
  html: 'HTML',
  plain: '純文字',
  empty: '空白',
}

const hasSource = computed(() => Boolean(source.value.trim()))
const canUseOutput = computed(() => Boolean(output.value) && isValid.value)

/**
 * 結果島頁尾顯示的狀態：暫時訊息優先，其次是等待貼上、轉換錯誤與轉換成功。
 */
const status = computed<{ tone: ToolStatusTone; text: string }>(() => {
  if (transientMessage.value) {
    return transientMessage.value
  }

  if (!isValid.value) {
    return { tone: 'error', text: issue.value || statusLabel.value }
  }

  return { tone: hasSource.value ? 'success' : 'neutral', text: statusLabel.value }
})

/**
 * 複製 Markdown，並在狀態區短暫顯示結果。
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
  <ToolPage title="剪貼簿轉 Markdown" description="貼上網頁、文件或純文字，轉成乾淨的 Markdown" fill>
    <ToolSplit>
      <template #start>
        <ToolIsland title="來源">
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
            name="clipboard-markdown-source"
            placeholder="在這裡貼上含格式的網頁內容或純文字…"
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
            aria-label="來源內容"
            @input="handleManualInput"
            @paste="handlePaste"
          />

          <template #footer>
            <ToolStats
              :items="[
                `來源 ${pasteStateLabels[pasteState]}`,
                inputMode === 'html' ? '以 HTML 處理' : '以純文字處理',
                `${inputStats.lines} 行`,
                `${inputStats.characters} 字元`,
              ]"
            />
          </template>
        </ToolIsland>
      </template>

      <template #end>
        <ToolIsland variant="result" title="Markdown">
          <div class="relative flex min-h-56 flex-1 flex-col md:min-h-[30svh] lg:min-h-48">
            <Textarea
              :model-value="output"
              :class="[toolWellClass('result'), 'flex-1 resize-none field-sizing-fixed p-3 font-mono leading-relaxed']"
              name="clipboard-markdown-output"
              readonly
              spellcheck="false"
              aria-label="Markdown 輸出內容"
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
                :stats="[`${outputStats.lines} 行`, `${outputStats.words} 字`, `${outputStats.characters} 字元`]"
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
