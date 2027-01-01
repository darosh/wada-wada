// What the app shows of a render of a video: the sign, the menu lines, the button that gives way last.
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { appMenu, type MenuActions, type MenuState } from '../../src/app-menu.ts'
import type { MenuItem } from '../../src/menu-item.ts'
import RecordingSign from '../../src/RecordingSign.svelte'
import type { Recording } from '../../src/recording.svelte.ts'

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

const idle = {
  phase: 'idle',
  mode: 'audio',
  note: '',
  seconds: 0,
  streams: { seconds: {} },
} as unknown as Recording

function sign(render?: { seconds: number; total: number }) {
  app = mount(RecordingSign, {
    target: document.body,
    props: { recording: idle, shape: '16:9' as never, left: 56, render },
  })
  flushSync()
  return document.querySelector<HTMLElement>('.recording')
}

test('a render says REC render, how far it is and how long, with the dot', () => {
  const found = sign({ seconds: 75.4, total: 120 })!
  expect(found.textContent).toMatch(/REC render 1:15\s+\/\s+2:00/)
  expect(found.querySelector('.dot')).not.toBeNull()
})

test('without a render there is no sign', () => {
  expect(sign()).toBeNull()
})

function menuOf(state: Partial<MenuState>, actions: Partial<MenuActions>) {
  const flags = new Proxy({}, { get: () => false })
  return appMenu(
    {
      flags,
      renderSeconds: 30,
      videoFps: 30,
      shape: '16:9',
      slots: [],
      examples: [],
      playing: false,
      themeNames: [],
      ...state,
    } as MenuState,
    {
      toggle: () => {},
      ...actions,
    } as MenuActions,
  )
}

/** Every line of the menu and its cards, flat. */
function lines(items: MenuItem[]): MenuItem[] {
  return items.flatMap((item) => [item, ...('items' in item ? lines(item.items) : [])])
}

test('Run > Render video starts a render', () => {
  const render = vi.fn()
  const line = lines(menuOf({}, { render })).find(
    (item) => item.kind === 'action' && item.label === 'Render video',
  )
  expect(line).toBeDefined()
  if (line?.kind === 'action') line.run()
  expect(render).toHaveBeenCalledOnce()
})

test('Settings > Recording offers 15, 30, 60 and 120 s, and marks the one that is kept', () => {
  const setRenderSeconds = vi.fn()
  const choices = lines(menuOf({ renderSeconds: 60 }, { setRenderSeconds })).filter(
    (item) => item.kind === 'choice' && item.label.startsWith('Render '),
  )
  expect(choices.map((c) => (c.kind === 'choice' ? c.label : ''))).toEqual([
    'Render 15 s',
    'Render 30 s',
    'Render 60 s',
    'Render 120 s',
  ])
  expect(choices.map((c) => c.kind === 'choice' && c.active)).toEqual([false, false, true, false])
  const last = choices.at(-1)
  if (last?.kind === 'choice') last.run()
  expect(setRenderSeconds).toHaveBeenCalledWith(120)
})
