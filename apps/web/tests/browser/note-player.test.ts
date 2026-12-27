// What happens when a note is played from the page: to an instrument, a MIDI output, a monitor,
// a keyboard or a pad, and the notes that sequences send on.
import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'
import { createNotePlayer, scheduleNotes } from '../../src/note-player.ts'
import { createNoteLog } from '../../src/notelog.ts'

type Event = Record<string, unknown>
function setup(nodes: Record<string, Event>, edges: [string, string][] = []) {
  const session = {
    graph: {
      nodes: Object.entries(nodes).map(([id, event]) => ({ id, event })),
      edges: edges.map(([from, to]) => ({ from, to })),
    },
    play: vi.fn(async () => 11),
    release: vi.fn(),
    onNotes: undefined as undefined | ((notes: unknown[]) => void),
  }
  const view = { hit: vi.fn(), heard: vi.fn(), note: vi.fn() }
  const noteLog = createNoteLog()
  const player = createNotePlayer(session as never, noteLog, () => view)
  return { session, view, noteLog, player }
}

const sent: number[][] = []
beforeEach(() => {
  sent.length = 0
  vi.stubGlobal('navigator', {
    requestMIDIAccess: async () => ({
      outputs: new Map([
        ['1', { name: 'Synth', send: (bytes: number[]) => sent.push(bytes) }],
        ['2', { name: 'Other', send: () => {} }],
      ]),
    }),
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('an instrument of the code plays through the session, and shows the note until released', async () => {
  const { player, session, noteLog } = setup({})
  const voice = await player.playNote('piano', 60, 0.5)
  expect(session.play).toHaveBeenCalledWith('piano', { note: 60, velocity: 0.5 })
  expect(noteLog.of('instrument:piano')).toEqual([[60, expect.any(Number), null]])
  player.releaseNote(voice!)
  expect(session.release).toHaveBeenCalledWith(11)
  expect(noteLog.of('instrument:piano')[0][2]).not.toBeNull()
})

test('an instrument that plays no note is no shown note', async () => {
  const { player, session, noteLog } = setup({})
  await player.playNote('piano')
  expect(session.play).toHaveBeenCalled()
  expect(noteLog.of('instrument:piano')).toEqual([])
})

test('a monitor shows the note, with a voice below zero', async () => {
  const { player, view, noteLog } = setup({ 'monitor:m': { kind: 'monitor' } })
  expect(await player.playNote('monitor:m')).toBeUndefined()
  const voice = await player.playNote('monitor:m', 64)
  expect(voice).toBeLessThan(0)
  expect(view.note).toHaveBeenCalledWith('monitor:m', 64, true)
  expect(noteLog.of('monitor:m')).toHaveLength(1)
  player.releaseNote(voice!)
  expect(view.note).toHaveBeenLastCalledWith('monitor:m', 64, false)
})

test('a MIDI output sends the bytes of its channel and device, and ends the note', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  const { player, view } = setup({
    'midiout:a': { kind: 'midiOut', channel: 3, device: 'Synth' },
  })
  const voice = await player.playNote('midiout:a', 60, 0.5)
  expect(sent).toEqual([[0x92, 60, 64]])
  expect(view.hit).toHaveBeenLastCalledWith('midiout:a', [3])
  player.releaseNote(voice!)
  await vi.advanceTimersByTimeAsync(200)
  expect(sent.at(-1)).toEqual([0x82, 60, 0])
  expect(view.hit).toHaveBeenLastCalledWith('midiout:a', [])
})

test('a MIDI output with no note or the wrong node plays nothing', async () => {
  const { player } = setup({ 'midiout:a': { kind: 'midiOut', channel: 1, device: '' }, x: {} })
  expect(await player.playNote('midiout:a')).toBeUndefined()
  expect(await player.playNote('midiout:gone', 60)).toBeUndefined()
  expect(sent).toEqual([])
})

test('a keyboard shows the note, and passes it on to what it is connected to unless thru is off', async () => {
  const { player, view, session } = setup(
    {
      'keyboard:k': { kind: 'keyboard', thru: true },
      'pad:p': { kind: 'pad', thru: false },
      'monitor:m': { kind: 'monitor' },
      synth: { kind: 'instrument', name: 'synth' },
    },
    [
      ['keyboard:k', 'synth'],
      ['keyboard:k', 'pad:p'],
      ['keyboard:k', 'monitor:m'],
      ['keyboard:k', 'unknown'],
    ],
  )
  expect(player.routed('keyboard:k')).toEqual(['synth', 'pad:p', 'monitor:m'])
  const voice = await player.playNote('keyboard:k', 60)
  expect(view.heard).toHaveBeenCalledWith('keyboard:k', [60])
  expect(session.play).toHaveBeenCalledWith('synth', { note: 60, velocity: undefined })
  expect(view.heard).toHaveBeenCalledWith('pad:p', [60])
  expect(view.note).toHaveBeenCalledWith('monitor:m', 60, true)
  player.releaseNote(voice!)
  await vi.waitFor(() => expect(session.release).toHaveBeenCalledWith(11))
  expect(view.heard).toHaveBeenCalledWith('keyboard:k', [])
  // what it passed on ends with it
  await vi.waitFor(() => expect(view.heard).toHaveBeenCalledWith('pad:p', []))
})

test('a note does not go round a loop of keyboards, nor to a node that is not one', async () => {
  const { player, view } = setup(
    {
      'keyboard:a': { kind: 'keyboard', thru: true },
      'keyboard:b': { kind: 'keyboard', thru: true },
    },
    [
      ['keyboard:a', 'keyboard:b'],
      ['keyboard:b', 'keyboard:a'],
    ],
  )
  await player.playNote('keyboard:a', 60)
  expect(view.heard).toHaveBeenCalledTimes(2)
  expect(await player.playNote('keyboard:gone', 60)).toBeUndefined()
  expect(await player.playNote('keyboard:a')).toBeUndefined()
})

test('releasing a voice that is not known goes to the session', () => {
  const { player, session } = setup({})
  player.releaseNote(99)
  expect(session.release).toHaveBeenCalledWith(99)
})

test('a MIDI input glows by channel while a note is held, a moment longer when it ends', () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  const { player, view } = setup({})
  player.glow('midi:a', 1, true)
  player.glow('midi:a', 2, true)
  player.glow('midi:a', 2, true)
  expect(view.hit).toHaveBeenLastCalledWith('midi:a', [1, 2])
  player.glow('midi:a', 2, false)
  expect(view.hit).toHaveBeenCalledTimes(3)
  vi.advanceTimersByTime(150)
  expect(view.hit).toHaveBeenLastCalledWith('midi:a', [1, 2])
  player.glow('midi:a', 2, false)
  vi.advanceTimersByTime(150)
  expect(view.hit).toHaveBeenLastCalledWith('midi:a', [1])
})

const epoch = () => performance.timeOrigin + performance.now()

test('the notes of a sequence reach what it is connected to when they play, and end', async () => {
  const { player, session, noteLog } = setup(
    {
      'monitor:m': { kind: 'monitor' },
      'clip:c': { kind: 'clip' },
    },
    [['clip:c', 'monitor:m']],
  )
  const scheduler = scheduleNotes(session as never, noteLog, player)
  const at = epoch() + 20
  session.onNotes!([{ node: 'clip:c', note: 60, at, length: 100, instrument: 'piano' }])
  expect(noteLog.of('clip:c')).toEqual([])
  await vi.waitFor(() => expect(noteLog.of('clip:c')).toHaveLength(1), { timeout: 2000 })
  expect(noteLog.of('instrument:piano')).toHaveLength(1)
  await vi.waitFor(() => expect(noteLog.of('clip:c')[0][2]).not.toBeNull(), { timeout: 2000 })
  expect(noteLog.of('monitor:m')[0][2]).not.toBeNull()
  scheduler.flush()
})

test('stopping drops the notes that did not begin and ends those that did', async () => {
  const { player, session, noteLog } = setup(
    { 'monitor:m': { kind: 'monitor' }, 'clip:c': { kind: 'clip' } },
    [['clip:c', 'monitor:m']],
  )
  const scheduler = scheduleNotes(session as never, noteLog, player)
  const now = epoch()
  session.onNotes!([
    { node: 'clip:c', note: 60, at: now + 10, length: 60_000 },
    { node: 'clip:c', note: 62, at: now + 60_000, length: 100 },
  ])
  await vi.waitFor(() => expect(noteLog.of('clip:c')).toHaveLength(1), { timeout: 2000 })
  scheduler.flush()
  await vi.waitFor(() => expect(noteLog.of('clip:c')[0][2]).not.toBeNull())
  expect(noteLog.of('clip:c')).toHaveLength(1)
})

function withPlugins() {
  const session = {
    graph: {
      nodes: [
        { id: 'keyboard:k', event: { kind: 'keyboard', thru: true } },
        { id: 'monitor:m', event: { kind: 'monitor' } },
        { id: 'synth', event: { kind: 'instrument', name: 'synth' } },
        { id: 'melody', midi: { in: false, out: true } },
        { id: 'strings', midi: { in: true, out: false } },
      ],
      edges: [
        { from: 'keyboard:k', to: 'strings', inPort: 'in:note' },
        { from: 'melody', to: 'monitor:m', outPort: 'out:note' },
        { from: 'melody', to: 'synth', outPort: 'out:note' },
        // a cable of the code between plugins is the plugin's own: nothing to route
        { from: 'melody', to: 'strings', outPort: 'out:note', inPort: 'in:note' },
      ],
    },
    play: vi.fn(async () => 11),
    release: vi.fn(),
    sendMidi: vi.fn(),
    onNotes: undefined as undefined | ((notes: unknown[]) => void),
    onMidi: undefined as undefined | ((messages: unknown[]) => void),
  }
  const view = { hit: vi.fn(), heard: vi.fn(), note: vi.fn() }
  const noteLog = createNoteLog()
  const player = createNotePlayer(session as never, noteLog, () => view)
  return { session, view, noteLog, player }
}

test('a keyboard sends a note to a plugin as MIDI, and the note off with the release', async () => {
  const { player, session, noteLog } = withPlugins()
  expect(player.routed('keyboard:k')).toEqual(['jig:strings'])
  const voice = await player.playNote('keyboard:k', 60, 0.5)
  expect(session.sendMidi).toHaveBeenCalledWith('strings', [0x90, 60, 64])
  expect(noteLog.of('strings')).toHaveLength(1)
  player.releaseNote(voice!)
  await vi.waitFor(() =>
    expect(session.sendMidi).toHaveBeenLastCalledWith('strings', [0x80, 60, 0]),
  )
  expect(noteLog.of('strings')[0][2]).not.toBeNull()
})

test('what a plugin sends is played on what the block connects it to, and not on a plugin that it is connected to in the code', async () => {
  const { player, session, view, noteLog } = withPlugins()
  expect(player.routed('melody')).toEqual(['monitor:m', 'synth'])
  const scheduler = scheduleNotes(session as never, noteLog, player)
  const at = epoch() + 20
  session.onMidi!([
    { node: 'melody', at, bytes: [0x90, 64, 100] },
    { node: 'melody', at: at + 80, bytes: [0x80, 64, 0] },
    // not notes
    { node: 'melody', at, bytes: [0xb0, 1, 5] },
  ])
  await vi.waitFor(() => expect(session.play).toHaveBeenCalledWith('synth', expect.anything()), {
    timeout: 2000,
  })
  expect(view.note).toHaveBeenCalledWith('monitor:m', 64, true)
  await vi.waitFor(() => expect(session.release).toHaveBeenCalledWith(11), { timeout: 2000 })
  expect(view.note).toHaveBeenLastCalledWith('monitor:m', 64, false)
  expect(session.sendMidi).not.toHaveBeenCalled()
  scheduler.flush()
})
