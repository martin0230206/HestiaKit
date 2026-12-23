<script setup lang="ts">
import { computed } from 'vue'
import { CheckIcon, ClipboardIcon, SaveIcon, Trash2Icon } from '@lucide/vue'
import SegmentedControl from '@/components/forms/SegmentedControl.vue'
import {
  ToolActionBar,
  ToolIsland,
  ToolPage,
  ToolSplit,
  ToolStats,
  ToolStatus,
  ToolWell,
  toolWellClass,
  type ToolStatusTone,
} from '@/components/tool-page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useMd5, type Md5HistoryRecord } from '@/composables/useMd5'
import { useTransientMessage, type TransientMessage } from '@/composables/useTransientMessage'

const {
  clearHistory,
  clearSource,
  copyOutput,
  copyState,
  deleteHistoryRecord,
  history,
  historyState,
  letterCase,
  loadHistoryRecord,
  md5LetterCaseOptions,
  output,
  outputStats,
  saveHistoryRecord,
  source,
  sourceStats,
} = useMd5()

const { message: transientMessage, show: showTransientMessage } = useTransientMessage()

/** 「記錄本次」各種結果對應的暫時訊息。 */
const historyMessages: Record<Exclude<typeof historyState.value, 'idle'>, TransientMessage> = {
  saved: { tone: 'success', text: '已加入紀錄' },
  duplicate: { tone: 'success', text: '已移到紀錄最上方' },
  empty: { tone: 'error', text: '沒有可記錄的內容' },
}

const recordDateFormatter = new Intl.DateTimeFormat('zh-TW', {
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

/**
 * 結果島頁尾顯示的狀態：暫時訊息優先，否則說明目前雜湊的來源。
 * MD5 對空字串也有雜湊值，因此空白輸入仍是可複製的有效結果。
 */
const status = computed<{ tone: ToolStatusTone; text: string }>(() => {
  if (transientMessage.value) {
    return transientMessage.value
  }

  return source.value ? { tone: 'success', text: '已產生雜湊' } : { tone: 'neutral', text: '空白輸入的雜湊' }
})

/**
 * 把紀錄的 ISO 時間字串格式化成「月/日 時:分」。
 *
 * @param value ISO 8601 時間字串。
 */
function formatRecordDate(value: string) {
  return recordDateFormatter.format(new Date(value))
}

/** 取得紀錄的大小寫名稱。 */
function getLetterCaseLabel(record: Md5HistoryRecord) {
  return record.letterCase === 'upper' ? '大寫' : '小寫'
}

/**
 * 複製雜湊值，並在狀態區短暫顯示結果。
 * 剪貼簿無法使用時顯示較久的錯誤訊息，提示改用手動選取。
 */
async function handleCopy() {
  await copyOutput()

  if (copyState.value === 'copied') {
    showTransientMessage({ tone: 'success', text: '已複製' })
  } else if (copyState.value === 'failed') {
    showTransientMessage({ tone: 'error', text: '無法存取剪貼簿，請手動選取雜湊值複製' }, 6000)
  }
}

/** 把目前的雜湊加入紀錄，並在狀態區短暫顯示結果。 */
function handleSave() {
  saveHistoryRecord()

  if (historyState.value !== 'idle') {
    showTransientMessage(historyMessages[historyState.value])
  }
}
</script>

<template>
  <ToolPage title="MD5 雜湊" description="在本機產生 MD5 雜湊值，可切換大小寫並保留有限紀錄">
    <template #actions="{ compact }">
      <Button
        variant="outline"
        :size="compact ? 'icon-lg' : 'lg'"
        :class="compact ? '' : 'px-3'"
        :disabled="!source"
        :aria-label="compact ? '記錄本次' : undefined"
        @click="handleSave"
      >
        <SaveIcon aria-hidden="true" />
        <span v-if="!compact">記錄本次</span>
      </Button>
    </template>

    <template #options>
      <SegmentedControl v-model="letterCase" label="輸出格式" :options="md5LetterCaseOptions" hide-label fit />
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
            :class="[toolWellClass(), 'min-h-40 flex-1 resize-none field-sizing-fixed p-3 font-mono leading-relaxed md:min-h-[30svh] lg:min-h-56']"
            name="md5-source"
            placeholder="輸入或貼上要計算雜湊的文字…"
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
            aria-label="MD5 輸入內容"
          />

          <template #footer>
            <ToolStats :items="[`${sourceStats.characters} 字元`, `${sourceStats.bytes} 位元組`]" />
          </template>
        </ToolIsland>
      </template>

      <template #end>
        <ToolIsland variant="result" title="雜湊值">
          <ToolWell class="grid min-h-32 flex-1 place-items-center p-5 md:min-h-[30svh] lg:min-h-56">
            <!-- xl 以下寬度固定為 16 個等寬字元，32 字元的雜湊整齊斷成兩行；xl 以上放得下就顯示成一行。只影響顯示，選取或複製的內容不含換行。 -->
            <output
              class="w-[16ch] max-w-full font-mono text-lg leading-relaxed font-medium break-all text-card-foreground select-all sm:text-xl xl:w-auto xl:text-lg 2xl:text-2xl"
              aria-label="MD5 雜湊值"
              translate="no"
            >
              {{ output }}
            </output>
          </ToolWell>

          <template #footer>
            <ToolActionBar>
              <ToolStatus :tone="status.tone" :text="status.text" :stats="[`${outputStats.characters} 字元`]" />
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

    <ToolIsland title="雜湊紀錄">
      <template #actions>
        <Badge variant="secondary" class="bg-foreground/[0.07] mr-1 tabular-nums" :aria-label="`共 ${history.length} 筆`">
          {{ history.length }}
        </Badge>
        <Button
          v-if="history.length > 0"
          variant="ghost"
          class="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/15"
          @click="clearHistory"
        >
          <Trash2Icon aria-hidden="true" />
          清空全部紀錄
        </Button>
      </template>

      <p v-if="history.length === 0" class="py-6 text-center text-sm text-muted-foreground">
        還沒有紀錄。按「記錄本次」把目前的雜湊存下來，紀錄只保存在這台裝置。
      </p>
      <ul v-else class="-mx-2 grid gap-1">
        <li v-for="record in history" :key="record.id" class="flex items-start gap-1">
          <Button
            variant="ghost"
            class="h-auto min-w-0 flex-1 justify-start px-3 py-2.5 text-left font-normal whitespace-normal"
            @click="loadHistoryRecord(record)"
          >
            <span class="grid min-w-0 flex-1 gap-1.5">
              <span class="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                <span>{{ getLetterCaseLabel(record) }}</span>
                <span>{{ formatRecordDate(record.createdAt) }}</span>
              </span>
              <span class="grid min-w-0 gap-1 text-sm sm:grid-cols-2 sm:gap-4">
                <span class="flex min-w-0 gap-2">
                  <span class="shrink-0 text-muted-foreground">輸入</span>
                  <span class="truncate font-mono">{{ record.input }}</span>
                </span>
                <span class="flex min-w-0 gap-2">
                  <span class="shrink-0 text-muted-foreground">雜湊</span>
                  <span class="truncate font-mono">{{ record.output }}</span>
                </span>
              </span>
            </span>
          </Button>
          <Button
            variant="ghost"
            size="icon-lg"
            class="mt-1 shrink-0 text-muted-foreground"
            aria-label="刪除這筆紀錄"
            title="刪除這筆紀錄"
            @click="deleteHistoryRecord(record.id)"
          >
            <Trash2Icon aria-hidden="true" />
          </Button>
        </li>
      </ul>
    </ToolIsland>
  </ToolPage>
</template>
