// A recording of what is done to a patch is a scenario that replays.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { parse, run } from '@wada-wada/scenario'
import fresh from '../../src/example-new.js?raw'
import { fromClick } from '../../../../packages/sandbox/tests/browser/click.ts'
import { Recorder, sourceStep } from '../../src/scenario/recorder.ts'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'
import { scenarioTarget } from './support/scenario-target.ts'

const CODE = `const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 220 });
osc.connect(ctx.destination);
osc.start();
`

const sessions: Session[] = []
afterEach(() => {
  for (const session of sessions.splice(0)) session.stop()
})

function make(code = CODE) {
  const session = new Session()
  sessions.push(session)
  const w = new Workspace(session, code)
  const recorder = new Recorder(w)
  w.journal = session.journal = recorder
  return { session, w, recorder }
}

async function ready(session: Session) {
  await vi.waitFor(
    () => {
      expect(session.ready).toBe(true)
      expect(session.loading).toBeFalsy()
    },
    { timeout: 10_000 },
  )
}

async function playing(code = CODE) {
  const made = make(code)
  await fromClick(() => void made.session.run(made.w.code, false, true))
  await ready(made.session)
  return made
}

const lines = (text: string) => text.split('\n')
const starting = (text: string, start: string) => lines(text).filter((l) => l.startsWith(start))

/** Runs a recording in a document that has the source it started from. */
async function replay(text: string, start = CODE) {
  const parsed = parse(text)
  if (!parsed.ok) throw new Error(parsed.errors.map((e) => `${e.line} ${e.message}`).join('\n'))
  const { w } = make(start)
  w.silentAgent = true
  return run(parsed.scenario, scenarioTarget(w))
}

test('typed code that was applied is in the recording, with no edit after it too', async () => {
  const { session, w, recorder } = await playing()
  recorder.record()
  w.code = w.code.replace('220', '330')
  w.applyTyped()
  await ready(session)
  const text = recorder.stop()
  expect(text).toContain('frequency: 330')
  const result = await replay(text)
  expect(result).toEqual({ ok: true })
}, 60_000)

test('a recording replays on a fresh workspace', async () => {
  const { session, w, recorder } = await playing()
  recorder.record()
  const gain = w.addNode('GainNode')!
  await ready(session)
  expect(w.apply({ type: 'connect', from: 'osc', to: gain })).toBe(true)
  await ready(session)
  for (const value of [0.4, 0.6]) {
    expect(w.apply({ type: 'setParam', node: gain, param: 'gain', value })).toBe(true)
    await ready(session)
  }
  expect(w.setSource(w.code.replace('220', '330'))).toEqual({ ok: true })
  await ready(session)
  const text = recorder.stop()
  expect(starting(text, 'add ')).toEqual([`add GainNode as $${gain}`])
  expect(starting(text, 'connect ')).toEqual([`connect osc $${gain}`])
  expect(starting(text, 'setParam ')).toEqual([`setParam $${gain} gain 0.6`])
  expect(await replay(text)).toEqual({ ok: true })
}, 60_000)

test('restarts are written with their reason, and are no run steps', async () => {
  const { session, w, recorder } = await playing()
  recorder.record()
  // a start that is changed can't be given to what plays
  expect(w.setSource(w.code.replace('osc.start();', 'osc.start(0);'))).toEqual({ ok: true })
  await ready(session)
  const text = recorder.stop()
  expect(text).toMatch(/\nend\nexpect restart 1 # .+/)
  expect(starting(text, 'run')).toEqual(['run'])
  expect(await replay(text)).toEqual({ ok: true })
}, 60_000)

test('typed text is recorded when it is run', async () => {
  const { session, w, recorder } = make()
  recorder.record()
  w.code = w.code.replace('220', '330')
  await fromClick(() => void session.run(w.code, false, true))
  await ready(session)
  const text = recorder.stop()
  expect(starting(text, 'setSource')).toHaveLength(0)
  expect(starting(text, 'setLines')).toEqual(['setLines 2 2'])
  expect(text.indexOf('frequency: 330')).toBeLessThan(text.indexOf('\nrun'))
  expect(text).not.toContain('expect restart')
}, 30_000)

test('undo of a recorded edit is undo, and undo of a move is nothing', () => {
  const { w, recorder } = make()
  recorder.record()
  expect(w.setSource(w.code.replace('220', '330'))).toEqual({ ok: true })
  expect(w.apply({ type: 'place', cells: { osc: [2, 2] } })).toBe(true)
  w.undo()
  w.undo()
  const text = recorder.stop()
  expect(starting(text, 'undo')).toEqual(['undo'])
  expect(starting(text, 'move')).toEqual([])
  expect(starting(text, 'setSource')).toHaveLength(0)
  expect(starting(text, 'setLines')).toEqual(['setLines 2 2'])
})

test('transport and mix are recorded, but not what the app does by itself', async () => {
  const { session, w, recorder } = await playing()
  void session.warmup(w.code)
  recorder.record()
  session.setMix(new Set(['osc']), new Set())
  session.unmix('osc')
  session.setMix(new Set(), new Set(['osc']))
  session.stop()
  await session.warmup(w.code)
  const text = recorder.stop()
  expect(starting(text, 'mute ')).toEqual(['mute osc on'])
  expect(starting(text, 'solo ')).toEqual(['solo osc on'])
  expect(starting(text, 'stop')).toEqual([])
}, 30_000)

test('a stop of what plays is recorded', async () => {
  const { session, recorder } = await playing()
  recorder.record()
  session.stop()
  expect(starting(recorder.stop(), 'stop')).toEqual(['stop'])
}, 30_000)

test('the editor is recorded, and a body keeps the layout block', () => {
  const { w, recorder } = make()
  expect(w.apply({ type: 'place', cells: { osc: [2, 2] } })).toBe(true)
  recorder.ui('open editor')
  recorder.record()
  recorder.ui('open editor')
  recorder.ui('close editor')
  const text = recorder.stop()
  expect(starting(text, 'open ')).toEqual(['open editor'])
  expect(starting(text, 'close ')).toEqual(['close editor'])
  expect(text.indexOf('end\n')).toBeLessThan(text.indexOf('open editor'))
  expect(text).toContain(w.code.slice(w.code.indexOf('//')).trimEnd())
})

test('the theme, the camera and the shots are recorded as lines of the page', () => {
  const { recorder } = make()
  recorder.page({ do: 'theme', name: 'neon' })
  recorder.record()
  recorder.page({ do: 'theme', name: 'neon' })
  recorder.page({ do: 'theme', name: 'paper' })
  recorder.page({ do: 'theme', name: 'paper' })
  recorder.camera({ x: 1.23456, y: 2, z: 0, reach: 300.5, tilt: 45, yaw: -10 })
  recorder.camera(undefined)
  recorder.page({ do: 'screenshot' })
  recorder.page({ do: 'screenshot' })
  const text = recorder.stop()
  expect(starting(text, 'theme ')).toEqual(['theme paper'])
  expect(starting(text, 'camera ')).toEqual(['camera 1.235 2 0 300.5 45 -10'])
  expect(starting(text, 'screenshot')).toEqual(['screenshot shot1', 'screenshot shot2'])
  expect(text.indexOf('end\n')).toBeLessThan(text.indexOf('theme paper'))
  expect(parse(text).ok).toBe(true)
})

test('a selection is recorded by the alias of a node that the recording added, and none clears it', async () => {
  const { w, recorder } = await playing()
  recorder.record()
  // the recording has the node it added as the alias `$id`
  const id = w.addNode('GainNode')!
  recorder.page({ do: 'select', node: 'osc' })
  recorder.page({ do: 'select', node: id })
  recorder.page({ do: 'select' })
  const text = recorder.stop()
  expect(starting(text, 'select ')).toEqual(['select osc', `select $${id}`, 'select none'])
  expect(parse(text).ok).toBe(true)
})

test('the info is recorded when it is shown or hidden, once for each change', () => {
  const { recorder } = make()
  recorder.page({ do: 'info', show: false })
  recorder.record()
  recorder.page({ do: 'info', show: false })
  recorder.page({ do: 'info', show: true })
  recorder.page({ do: 'info', show: true })
  recorder.page({ do: 'info', show: false })
  const text = recorder.stop()
  expect(text.split('\n').filter((l) => /^(show|hide) info$/.test(l))).toEqual([
    'show info',
    'hide info',
  ])
})

test('the page is not recorded while nothing records, and the shots count again in a new one', () => {
  const { recorder } = make()
  recorder.page({ do: 'screenshot' })
  recorder.camera({ x: 0, y: 0, z: 0, reach: 1, tilt: 0, yaw: 0 })
  expect(recorder.view()).toBe('')
  recorder.record()
  recorder.page({ do: 'screenshot' })
  recorder.stop()
  recorder.record()
  recorder.page({ do: 'screenshot' })
  expect(starting(recorder.stop(), 'screenshot')).toEqual(['screenshot shot1'])
})

test('nothing is recorded before record, and view gives the last recording', () => {
  const { w, recorder } = make()
  expect(recorder.view()).toBe('')
  w.addNode('GainNode')
  expect(recorder.view()).toBe('')
  recorder.record()
  const text = recorder.stop()
  w.addNode('GainNode')
  expect(recorder.view()).toBe(text)
})

test('a new file right after record is all that the recording starts with', async () => {
  const { session, w, recorder } = await playing()
  recorder.record()
  // as the page loads a document
  session.stop()
  w.code = fresh
  recorder.loaded(fresh)
  expect(recorder.stop()).toBe('newFile\n')
}, 60_000)

test('a new file after an edit keeps what was done before it', async () => {
  const { session, w, recorder } = await playing()
  recorder.record()
  expect(w.apply({ type: 'setParam', node: 'osc', param: 'frequency', value: 330 })).toBe(true)
  await ready(session)
  session.stop()
  w.code = fresh
  recorder.loaded(fresh)
  const text = recorder.stop()
  expect(starting(text, 'setSource')).toHaveLength(0)
  expect(lines(text).slice(-3)).toEqual(['stop', 'newFile', ''])
}, 60_000)

test('a change of the text of a tip, typed in the metadata block, is in the recording', async () => {
  const { session, w, recorder } = await playing()
  expect(w.addNode('Tip')).toBeTruthy()
  await ready(session)
  expect(w.code).toContain('"text":"!"')
  const start = w.code
  recorder.record()
  w.code = w.code.replace('"text":"!"', '"text":"Mind the gap"')
  w.applyTyped()
  await ready(session)
  const text = recorder.stop()
  expect(starting(text, 'setTip')).toEqual(['setTip tip:tip "Mind the gap"'])
  expect(starting(text, 'setSource')).toHaveLength(0)
  expect(await replay(text, start)).toEqual({ ok: true })
}, 60_000)

test('the text of a tip typed in the editor is taken at once, and is one step', async () => {
  const { session, w, recorder } = await playing()
  expect(w.addNode('Tip')).toBeTruthy()
  await ready(session)
  const start = w.code
  recorder.record()
  for (const word of ['O', 'OS', 'OSC'])
    w.typed(w.code.replace(/"text":"[^"]*"/, `"text":"${word}"`))
  await ready(session)
  expect(w.edited).toBe(false)
  const text = recorder.stop()
  expect(starting(text, 'setTip')).toEqual(['setTip tip:tip OSC'])
  expect(starting(text, 'setSource')).toHaveLength(0)
  expect(await replay(text, start)).toEqual({ ok: true })
}, 60_000)

test('setTip puts the text of a tip in the layout block', async () => {
  const { w, session } = make()
  await session.warmup(w.code)
  await ready(session)
  const id = w.addNode('Tip')!
  await ready(session)
  const parsed = parse(`setTip ${id} "Mind the gap"\nsetTip ${id} ""\nsetTip ${id} Back`)
  if (!parsed.ok) throw new Error('does not parse')
  expect(await run(parsed.scenario, scenarioTarget(w))).toEqual({ ok: true })
  expect(w.code).toContain('"text":"Back"')
}, 60_000)

test('typed code is recorded as the lines that changed', async () => {
  const { session, w, recorder } = await playing()
  recorder.record()
  w.code = w.code.replace('220', '330')
  w.applyTyped()
  await ready(session)
  w.code = w.code.replace('osc.start();', 'osc.start();\n\nconst x = 1;')
  w.applyTyped()
  await ready(session)
  const text = recorder.stop()
  expect(starting(text, 'setSource')).toHaveLength(0)
  expect(starting(text, 'setLines')).toEqual(['setLines 2 2', 'setLines 5 4'])
  expect(text).toContain('const osc = new OscillatorNode(ctx, { frequency: 330 });')
  expect(await replay(text)).toEqual({ ok: true })
}, 60_000)

const setLines = (from: number, to: number, code: string) => ({
  action: 'setLines',
  from,
  to,
  code,
})

test('the lines that changed are told as setLines, or the whole text when they cannot be', () => {
  const was = 'a;\nb;\nc;\nd;\n'
  expect(sourceStep(was, 'a;\nB;\nc;\nd;\n')).toEqual(setLines(2, 2, 'B;\n'))
  expect(sourceStep(was, 'a;\nb;\nx;\ny;\nc;\nd;\n')).toEqual(setLines(3, 2, 'x;\ny;\n'))
  expect(sourceStep(was, 'a;\nd;\n')).toEqual(setLines(2, 3, ''))
  expect(sourceStep(was, 'a;\nb;\nc;\nd;\ne;\n')).toEqual(setLines(5, 4, 'e;\n'))
  // a blank line alone is no body: the line before it comes along
  expect(sourceStep(was, 'a;\nb;\n\nc;\nd;\n')).toEqual(setLines(2, 2, 'b;\n\n'))
  // a line `end` would end the body
  expect(sourceStep(was, 'a;\nend\nc;\nd;\n')).toEqual({
    action: 'setSource',
    code: 'a;\nend\nc;\nd;\n',
  })
  // the end of the text without a line break
  expect(sourceStep('a;\nb;', 'a;\nc;')).toEqual(setLines(2, 2, 'c;\n'))
  expect(sourceStep(was, was).action).toBe('setSource')
})

test('a recording tells when its text grows, so the panel can show it', () => {
  const { recorder } = make()
  const told = vi.fn()
  recorder.grown = told
  recorder.record()
  const before = told.mock.calls.length
  recorder.page({ do: 'theme', name: 'neon' })
  expect(told.mock.calls.length).toBeGreaterThan(before)
  expect(recorder.view()).toContain('theme neon')
})

test('an example that is loaded is `load example`, not its text', () => {
  const { w, recorder } = make()
  recorder.record()
  w.code = `${CODE}// another\n`
  recorder.loaded(CODE, 'formant')
  const text = recorder.stop()
  expect(starting(text, 'load example')).toEqual(['load example formant'])
  expect(starting(text, 'setSource')).toHaveLength(0)
  expect(starting(text, 'newFile')).toHaveLength(0)
})

test('text that was typed and never applied is in the recording when it ends', () => {
  const { w, recorder } = make()
  recorder.record()
  w.code = w.code.replace('220', '330')
  const text = recorder.stop()
  expect(starting(text, 'setLines')).toEqual(['setLines 2 2'])
})
