// The app, with the policy emptied: loading an example that imports from a host asks about it.
import { beforeAll, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { loadExample } from './menu.ts'

const one = <T extends HTMLElement>(selector: string) => {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}

beforeAll(async () => {
  // a policy that allows nothing, as when the user deleted the defaults
  localStorage.setItem('wada-wada:policy', '# nothing\n')
  const root = document.createElement('div')
  root.id = 'app'
  document.body.append(root)
  await import('../../src/main.ts')
  await vi.waitFor(() => one('canvas'), 10_000)
}, 40_000)

test('loading external-foley asks for its host, and Allow for this session lets it load, and a run does not ask again', async () => {
  void loadExample('external-foley')
  await vi.waitFor(() => one('[data-permission]'), 10_000)
  expect(one('[data-permission]').textContent).toContain(
    'https://cdn.jsdelivr.net/npm/@foleyjs/core',
  )
  expect(one<HTMLInputElement>('[data-permission-line]').value).toBe(
    'https://cdn.jsdelivr.net/npm/@foleyjs/',
  )
  await userEvent.click(one('[data-permission-session]'))
  await vi.waitFor(() => expect(document.querySelector('[data-permission]')).toBeNull())
  expect(localStorage.getItem('wada-wada:policy')).toBe('# nothing\n')
  // the run that follows the load
  await vi.waitFor(() => one('[data-action="run"]'), 20_000)
  await userEvent.click(one('[data-action="run"]'))
  await vi.waitFor(() => one('[data-action="stop"]'), 20_000)
  expect(document.querySelector('[data-permission]')).toBeNull()
}, 40_000)

test('loading an example that listens asks for the origin of the page, and Deny runs it without, and it does not ask again', async () => {
  void loadExample('input-recording')
  await vi.waitFor(() => one('[data-permission-input]'), 10_000)
  expect(one('[data-permission-input]').textContent).toContain(location.host)
  await userEvent.click(one('[data-permission-input-deny]'))
  await vi.waitFor(() => expect(document.querySelector('[data-permission-input]')).toBeNull())
  // the run that follows the load
  await vi.waitFor(() => one('[data-action="run"]'), 20_000)
  await userEvent.click(one('[data-action="run"]'))
  await vi.waitFor(() => one('[data-action="stop"]'), 20_000)
  expect(document.querySelector('[data-permission-input]')).toBeNull()
}, 40_000)

test('Always allow is kept for the next visit, so that the page does not ask again', async () => {
  const { recallListening, rememberListening } = await import('../../src/preferences.ts')
  localStorage.removeItem('wada-wada:listening')
  expect(recallListening()).toBe(false)
  rememberListening()
  expect(localStorage.getItem('wada-wada:listening')).toBe('yes')
  expect(recallListening()).toBe(true)
  localStorage.removeItem('wada-wada:listening')
})
