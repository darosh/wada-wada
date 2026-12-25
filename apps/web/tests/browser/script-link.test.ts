// The script as a link: File > Share makes it, and opening it keeps the script in a slot.
import { packText, unpackText } from '../../src/share/share.ts'
import { expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { loadExample, reveal } from './menu.ts'

const code = 'const ctx = new AudioContext()\n// shared ♫\n'
const notice = () => document.querySelector('[data-note="notice"]')?.textContent ?? ''
const stored = (n: number) =>
  JSON.parse(localStorage.getItem(`wada-wada:local:${n}`) ?? 'null') as { code: string } | null
const share = async () => {
  await reveal('File')
  await userEvent.click(document.querySelector<HTMLElement>('[data-menu-item="Share"]')!)
}

test('a link of the address opens its script in a slot, and Share makes such a link', async () => {
  localStorage.clear()
  history.replaceState(null, '', `#script=${await packText(code)}`)
  const root = document.createElement('div')
  root.id = 'app'
  document.body.append(root)
  const copied: string[] = []
  vi.spyOn(navigator.clipboard, 'write').mockImplementation(async ([item]) => {
    copied.push(await (await item!.getType('text/plain')).text())
  })
  await import('../../src/main.ts')

  await vi.waitFor(() => expect(location.hash).toBe('#local-1'), 20_000)
  expect(stored(1)?.code).toBe(code)

  await share()
  await vi.waitFor(() => expect(copied).toHaveLength(1))
  const link = new URL(copied[0]!)
  expect(link.hash).toMatch(/^#script=A/)
  expect(await unpackText(link.hash.slice('#script='.length))).toBe(code)

  // the same script again takes no second slot
  await loadExample('formant')
  location.hash = link.hash
  await vi.waitFor(() => expect(location.hash).toBe('#local-1'))
  expect(stored(2)).toBeNull()

  location.hash = '#script=nothing'
  await vi.waitFor(() => expect(notice()).toContain('This script link cannot be read'))
  expect(location.hash).toBe('#local-1')
}, 60_000)
