// @vitest-environment jsdom

import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import type { Base64HistoryRecord } from '@/composables/useBase64'
import Base64HistoryDrawer from './Base64HistoryDrawer.vue'

const history: Base64HistoryRecord[] = [
  {
    id: 'record-1',
    operation: 'encode',
    alphabet: 'standard',
    input: 'HestiaKit',
    output: 'SGVzdGlhS2l0',
    createdAt: '2026-01-02T03:04:00.000Z',
  },
  {
    id: 'record-2',
    operation: 'decode',
    alphabet: 'url-safe',
    input: 'c2FtcGxl',
    output: 'sample',
    createdAt: '2026-01-02T03:05:00.000Z',
  },
]

function mountDrawer(records: Base64HistoryRecord[] = history) {
  return mount(Base64HistoryDrawer, {
    attachTo: document.body,
    props: {
      history: records,
    },
  })
}

function getTrigger() {
  return document.body.querySelector<HTMLButtonElement>('[data-slot="sheet-trigger"]')!
}

function getPanel() {
  return document.body.querySelector<HTMLElement>('[data-slot="sheet-content"]')
}

async function openPanel() {
  getTrigger().click()
  await nextTick()
  await nextTick()
}

describe('Base64HistoryDrawer', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('預設只顯示帶筆數的觸發鈕，不留常駐面板', () => {
    const wrapper = mountDrawer()
    const trigger = getTrigger()

    expect(trigger.textContent).toContain('紀錄')
    expect(trigger.textContent).toContain('2')
    expect(trigger.getAttribute('aria-label')).toBe('轉換紀錄，共 2 筆')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(getPanel()).toBeNull()
    expect(document.body.querySelector('aside')).toBeNull()

    wrapper.unmount()
  })

  it('compact 模式的觸發鈕只顯示圖示與筆數', () => {
    const wrapper = mount(Base64HistoryDrawer, {
      attachTo: document.body,
      props: { history, compact: true },
    })

    expect(getTrigger().textContent?.trim()).toBe('2')
    expect(getTrigger().getAttribute('aria-label')).toBe('轉換紀錄，共 2 筆')

    wrapper.unmount()
  })

  it('按下觸發鈕後以對話框顯示紀錄', async () => {
    const wrapper = mountDrawer()

    await openPanel()

    const panel = getPanel()
    expect(panel).not.toBeNull()
    expect(panel!.getAttribute('role')).toBe('dialog')
    expect(panel!.textContent).toContain('轉換紀錄')
    expect(panel!.textContent).toContain('SGVzdGlhS2l0')
    expect(panel!.textContent).toContain('解碼URL-safe')
    expect(getTrigger().getAttribute('aria-expanded')).toBe('true')

    wrapper.unmount()
  })

  it('套用紀錄會發出 load 並關閉面板', async () => {
    const wrapper = mountDrawer()

    await openPanel()
    getPanel()!.querySelector<HTMLButtonElement>('li button')!.click()
    await nextTick()

    expect(wrapper.emitted('load')).toEqual([[history[0]]])
    expect(getTrigger().getAttribute('aria-expanded')).toBe('false')

    wrapper.unmount()
  })

  it('刪除與清空會發出對應事件，面板維持開啟', async () => {
    const wrapper = mountDrawer()

    await openPanel()
    const panel = getPanel()!
    panel.querySelector<HTMLButtonElement>('button[aria-label="刪除這筆紀錄"]')!.click()
    const clearButton = Array.from(panel.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('清空全部紀錄'),
    )!
    clearButton.click()
    await nextTick()

    expect(wrapper.emitted('delete')).toEqual([['record-1']])
    expect(wrapper.emitted('clear')).toHaveLength(1)
    expect(getTrigger().getAttribute('aria-expanded')).toBe('true')

    wrapper.unmount()
  })

  it('沒有紀錄時顯示空狀態，且不提供清空按鈕', async () => {
    const wrapper = mountDrawer([])

    await openPanel()

    const panel = getPanel()!
    expect(panel.textContent).toContain('還沒有紀錄')
    expect(panel.textContent).not.toContain('清空全部紀錄')

    wrapper.unmount()
  })
})
