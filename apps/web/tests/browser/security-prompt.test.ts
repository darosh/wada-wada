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

test('loading external-foley asks for its host, and Allow once lets it load', async () => {
  void loadExample('external-foley')
  await vi.waitFor(() => one('[data-permission]'), 10_000)
  expect(one('[data-permission]').textContent).toContain(
    'https://cdn.jsdelivr.net/npm/@foleyjs/core',
  )
  expect(one<HTMLInputElement>('[data-permission-line]').value).toBe(
    'https://cdn.jsdelivr.net/npm/@foleyjs/',
  )
  await userEvent.click(one('[data-permission-once]'))
  await vi.waitFor(() => expect(document.querySelector('[data-permission]')).toBeNull())
  expect(localStorage.getItem('wada-wada:policy')).toBe('# nothing\n')
}, 40_000)
