// Dropping a MIDI file on the app: the stages, the clips in the code, the refusals.
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const none = (selector: string) => expect(document.querySelector(selector)).toBeNull()
const cells = () =>
  Object.keys(
    (
      one('[data-view="3d"]') as HTMLElement & {
        view: { cells(): Record<string, [number, number]> }
      }
    ).view.cells(),
  )
/** The code as the app last kept it for the next visit. */
const kept = (): string =>
  JSON.parse(
    localStorage.getItem(`wada-wada:local:${/local-(\d+)/.exec(location.hash)?.[1]}`) ?? '{}',
  ).code ?? ''

const varlen = (n: number) => {
  const bytes = [n & 0x7f]
  while ((n >>= 7)) bytes.unshift((n & 0x7f) | 0x80)
  return bytes
}

/** A format 0 file of 96 ticks to the beat: notes as [tick, length, midi note]. */
function smf(notes: [number, number, number][]): Uint8Array {
  const events = notes
    .flatMap(([tick, length, note]) => [
      { tick, order: 1, data: [0x90, note, 90] },
      { tick: tick + length, order: 0, data: [0x80, note, 0] },
    ])
    .toSorted((a, b) => a.tick - b.tick || a.order - b.order)
  const track = [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20]
  let last = 0
  for (const e of events) {
    track.push(...varlen(e.tick - last), ...e.data)
    last = e.tick
  }
  track.push(0, 0xff, 0x2f, 0)
  const length = track.length
  return Uint8Array.from([
    ...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96].concat([
      0x4d,
      0x54,
      0x72,
      0x6b,
      length >>> 24,
      (length >> 16) & 255,
      (length >> 8) & 255,
      length & 255,
    ]),
    ...track,
  ])
}

/** `bars` bars of 4/4 with the same two notes in each. */
const phrase = (bars: number) =>
  Array.from({ length: bars }, (_, b): [number, number, number][] => [
    [b * 384, 96, 60],
    [b * 384 + 192, 96, 64],
  ]).flat()

/** What the browser does when a file is let go over the page, at `x` from its left edge. */
function drop(name: string, bytes: Uint8Array | string, target: EventTarget = window, x = 800) {
  const data = new DataTransfer()
  data.items.add(new File([bytes as BlobPart], name))
  const event = new DragEvent('drop', {
    dataTransfer: data,
    clientX: x,
    bubbles: true,
    cancelable: true,
  })
  target.dispatchEvent(event)
  return event.defaultPrevented
}

describe('dropping a MIDI file', () => {
  beforeAll(async () => {
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    history.replaceState(null, '', '#formant')
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
    await userEvent.click(one('[data-action="run"]'))
    await vi.waitFor(
      () => expect(one('[data-action="add-node"]').hasAttribute('disabled')).toBe(false),
      20_000,
    )
  })

  test('a file that is not MIDI is left to the browser', () => {
    expect(drop('photo.png', 'hello')).toBe(false)
    none('[data-import]')
  })

  test('garbage with a MIDI name says what is wrong and changes nothing', async () => {
    const before = kept()
    expect(drop('broken.mid', 'this is text')).toBe(true)
    await vi.waitFor(() => expect(one('[data-problem]').textContent).toContain('not a MIDI file'))
    expect(kept()).toBe(before)
    await userEvent.click(one('[data-action="import-close"]'))
    none('[data-import]')
  })

  test('the stages are shown and the clips are written to the code', async () => {
    const before = kept()
    expect(drop('Song.mid', smf(phrase(16)))).toBe(true)
    await vi.waitFor(() => one('[data-import]'))
    await vi.waitFor(() => one('[data-written]'), 20_000)
    for (const stage of ['dropped', 'read', 'split', 'convert', 'optimize', 'write'])
      expect(one(`[data-stage="${stage}"]`).classList.contains('done')).toBe(true)
    expect(one('[data-clips]').textContent).toContain('track 1 ch 1')
    await vi.waitFor(() => expect(kept()).not.toBe(before), 5000)
    const code = kept()
    expect(code).toContain('new Clock(')
    expect(code).toContain('voiceGain')
    expect(code).not.toContain('autostart')
    expect(code).toContain('name: "track 1 ch 1"')
    await vi.waitFor(() => expect(cells()).toContain('clip:track_1_ch_1'), 20_000)
    await userEvent.click(one('[data-action="import-close"]'))
  })

  test('over the code it does nothing, and the editor is not given the file', async () => {
    const before = kept()
    await userEvent.keyboard('{Escape}')
    const code = await vi.waitFor(() => one('.code'))
    const seen: string[] = []
    code.addEventListener('drop', () => seen.push('editor'))
    const over = drop('Song.mid', smf(phrase(4)), code, 100)
    // swallowed, not imported, and the editor did not see it, so no name was typed into the text
    expect(over).toBe(true)
    await new Promise((r) => setTimeout(r, 300))
    none('[data-import]')
    expect(seen).toEqual([])
    expect(kept()).toBe(before)
    // and the free part of the 3D view takes it
    drop('Song.mid', smf(phrase(4)), window, 1400)
    await vi.waitFor(() => one('[data-written]'), 20_000)
    await userEvent.click(one('[data-action="import-close"]'))
    await userEvent.keyboard('{Escape}')
  })

  test('cancelling leaves the code as it was', async () => {
    const before = kept()
    // a long clip with a different bar every time takes a while to look through
    const notes: [number, number, number][] = []
    for (let b = 0; b < 990; b++)
      for (let k = 0; k < 8; k++)
        notes.push([b * 384 + k * 48 + (b % 7), 40, 40 + ((b * 7 + k * 3) % 40)])
    // cancel from an observer, at the first moment the button is there: a click sent from here
    // would come after the work of a small file is done
    const stop = new MutationObserver(() => {
      document.querySelector<HTMLElement>('[data-action="import-cancel"]')?.click()
    })
    stop.observe(document.body, { childList: true, subtree: true })
    drop('Long.mid', smf(notes))
    await vi.waitFor(() => one('[data-cancelled]'), 20_000)
    stop.disconnect()
    expect(kept()).toBe(before)
    none('[data-written]')
  })
})
