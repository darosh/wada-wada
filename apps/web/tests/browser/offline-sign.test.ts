// The sign of a recording says a render: the red dot and REC offline, the seconds of the render.
import { afterEach, expect, test } from 'vite-plus/test'
import { flushSync, mount, unmount } from 'svelte'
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

function show(
  offline?: { seconds: number },
  takes: { key: string; name: string; seconds: number }[] = [],
) {
  app = mount(RecordingSign, {
    target: document.body,
    props: { recording: idle, shape: '16:9' as never, left: 56, takes, offline },
  })
  flushSync()
  return document.querySelector<HTMLElement>('.recording')
}

test('a render says REC offline and the seconds of the render, with the dot', () => {
  const sign = show({ seconds: 75.4 })!
  expect(sign.textContent).toMatch(/REC\s+offline 1:15/)
  expect(sign.querySelector('.dot')).not.toBeNull()
})

test('the takes that are on are not counted by the clock of the wall while it renders', () => {
  const sign = show({ seconds: 3 }, [{ key: 'a:x', name: 'kick', seconds: 40 }])!
  expect(sign.textContent).not.toContain('kick')
})

test('without a render and without takes there is no sign, as before', () => {
  expect(show()).toBeNull()
})
