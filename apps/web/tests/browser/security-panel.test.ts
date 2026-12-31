// Settings > Security policy: the text of the policy, saved or not, and the dialog of a script that asks.
import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'
import { mount, unmount } from 'svelte'
import { userEvent } from 'vite-plus/test/browser/context'
import { DEFAULT_POLICY } from '@wada-wada/sandbox'
import PermissionDialog from '../../src/PermissionDialog.svelte'
import SecurityPanel from '../../src/SecurityPanel.svelte'
import { loadPolicyText, resetPolicy } from '../../src/policy-store.ts'

let app: Record<string, unknown> | undefined
beforeEach(() => resetPolicy())
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  resetPolicy()
})

const one = <T extends HTMLElement>(selector: string) => {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!
const text = () => one<HTMLTextAreaElement>('textarea')

function open(onclose = () => {}, onlistening = () => {}) {
  app = mount(SecurityPanel, { target: document.body, props: { onclose, onlistening } })
}

test('the panel shows the defaults when nothing was saved', () => {
  open()
  expect(text().value).toBe(DEFAULT_POLICY)
})

test('a bad line is named by its number and Save waits for it to be fixed', async () => {
  open()
  await userEvent.fill(text(), `${DEFAULT_POLICY}http://a.com/x/\n`)
  const line = DEFAULT_POLICY.split('\n').length
  await vi.waitFor(() => expect(document.body.textContent).toContain(`line ${line}`))
  expect(button('Save').disabled).toBe(true)
})

test('Save keeps a valid line and closes', async () => {
  const onclose = vi.fn()
  open(onclose)
  await userEvent.fill(text(), `${DEFAULT_POLICY}https://unpkg.com/\n`)
  await userEvent.click(button('Save'))
  expect(loadPolicyText()).toContain('https://unpkg.com/')
  expect(onclose).toHaveBeenCalled()
})

test('Save hands over whether listening is allowed without asking, and Cancel does not', async () => {
  localStorage.removeItem('wada-wada:listening')
  const onlistening = vi.fn()
  open(() => {}, onlistening)
  const box = one<HTMLInputElement>('[data-security-listening]')
  expect(box.checked).toBe(false)
  await userEvent.click(box)
  await userEvent.click(button('Cancel'))
  expect(onlistening).not.toHaveBeenCalled()
  await userEvent.click(box)
  await userEvent.click(button('Save'))
  expect(onlistening).toHaveBeenCalledWith(false)
})

test('Cancel keeps nothing', async () => {
  const onclose = vi.fn()
  open(onclose)
  await userEvent.fill(text(), `${DEFAULT_POLICY}https://unpkg.com/\n`)
  await userEvent.click(button('Cancel'))
  expect(loadPolicyText()).toBe(DEFAULT_POLICY)
  expect(onclose).toHaveBeenCalled()
})

test('Defaults refills the text, and stores nothing until Save', async () => {
  open()
  await userEvent.fill(text(), 'https://unpkg.com/\n')
  await userEvent.click(button('Defaults'))
  expect(text().value).toBe(DEFAULT_POLICY)
  expect(loadPolicyText()).toBe(DEFAULT_POLICY)
})

test('the dialog suggests the line for each host, and gives the edited line with the answer', async () => {
  const onanswer = vi.fn()
  app = mount(PermissionDialog, {
    target: document.body,
    props: {
      requests: [{ url: 'https://unpkg.com/a/b/x.js', role: 'script', start: 0, end: 0 }],
      onanswer,
    },
  })
  const input = one<HTMLInputElement>('[data-permission-line]')
  expect(input.value).toBe('https://unpkg.com/a/b/')
  await userEvent.fill(input, 'https://unpkg.com/a/')
  await userEvent.click(button('Always allow'))
  expect(onanswer).toHaveBeenCalledWith('always', ['https://unpkg.com/a/'])
})
