import { expect, test } from 'vite-plus/test'
import { parse, type Command } from '../src/index.ts'

function commands(text: string): Command[] {
  const result = parse(text)
  if (!result.ok) throw new Error(result.errors.map((e) => `${e.line}: ${e.message}`).join('; '))
  return result.scenario.commands
}

const errors = (text: string) => {
  const result = parse(text)
  if (result.ok) throw new Error('parsed')
  return result.errors
}

test('a step with an alias', () => {
  expect(commands('add DelayNode as d')).toEqual([
    { line: 1, kind: 'step', step: { action: 'add', nodeType: 'DelayNode' }, as: 'd', try: false },
  ])
})

test('comments, whole-line or trailing, and blank lines are dropped', () => {
  expect(commands('# why\n\nrun  # now\n')).toEqual([
    { line: 3, kind: 'step', step: { action: 'run' }, try: false },
  ])
})

test('setLines takes its body up to end, and # inside the body stays', () => {
  const [c] = commands('setLines 2 3\nclass A { #x = 1 }\nconst s = "a # b"\nend\n')
  expect(c).toMatchObject({
    kind: 'step',
    step: { action: 'setLines', from: 2, to: 3, code: 'class A { #x = 1 }\nconst s = "a # b"\n' },
  })
})

test('setSource takes a body, and the line after end is read again', () => {
  const list = commands('setSource\nconst a = 1\nend\nrun\n')
  expect(list).toHaveLength(2)
  expect(list[1]).toMatchObject({ line: 4, step: { action: 'run' } })
})

test('values are numbers, booleans, quoted strings or bare words', () => {
  const [a, b, c, d] = commands(
    'setParam osc frequency 440\nsetProp osc type sawtooth\nsetProp osc loop true\nsetProp osc label "a b"',
  ) as Extract<Command, { kind: 'step' }>[]
  expect(a!.step).toEqual({ action: 'setParam', node: 'osc', param: 'frequency', value: 440 })
  expect(b!.step).toMatchObject({ prop: 'type', value: 'sawtooth' })
  expect(c!.step).toMatchObject({ value: true })
  expect(d!.step).toMatchObject({ value: 'a b' })
})

test('on and off become a boolean, and a cell is made from numbers', () => {
  const [m, mv, mf] = commands('mute osc on\nmove osc 2 3\nmove osc 2 3 1') as Extract<
    Command,
    { kind: 'step' }
  >[]
  expect(m!.step).toEqual({ action: 'mute', node: 'osc', on: true })
  expect(mv!.step).toEqual({ action: 'move', node: 'osc', cell: [2, 3] })
  expect(mf!.step).toMatchObject({ cell: [2, 3, 1] })
})

test('try marks a step that may be refused', () => {
  expect(commands('try connect a b')[0]).toMatchObject({ kind: 'step', try: true })
})

test('the other steps: connect with a param, clip, play, group', () => {
  const list = commands(
    'connect a b frequency\nclip c1 start\nplay lead 60\ngroup g a b c',
  ) as Extract<Command, { kind: 'step' }>[]
  expect(list.map((c) => c.step)).toEqual([
    { action: 'connect', from: 'a', to: 'b', param: 'frequency' },
    { action: 'clip', node: 'c1', state: 'start' },
    { action: 'play', instrument: 'lead', note: 60 },
    { action: 'group', name: 'g', members: ['a', 'b', 'c'] },
  ])
})

test('expect lines', () => {
  const cases: [string, unknown][] = [
    ['expect restart 0', { kind: 'restart', n: 0 }],
    ['expect pending true', { kind: 'pending', pending: true }],
    ['expect pending false', { kind: 'pending', pending: false }],
    ['expect bypassed f on', { kind: 'mix', what: 'bypassed', node: 'f', on: true }],
    ['expect muted f off', { kind: 'mix', what: 'muted', node: 'f', on: false }],
    ['expect node osc type OscillatorNode', { kind: 'node', id: 'osc', type: 'OscillatorNode' }],
    ['expect no node osc', { kind: 'node', id: 'osc', absent: true }],
    ['expect edge a>b', { kind: 'edge', id: 'a>b' }],
    ['expect no edge a>b', { kind: 'edge', id: 'a>b', absent: true }],
    [
      'expect param osc frequency = 220',
      { kind: 'param', node: 'osc', param: 'frequency', op: '=', value: 220 },
    ],
    ['expect code contains "a b"', { kind: 'code', text: 'a b', absent: false }],
    ['expect code lacks foo', { kind: 'code', text: 'foo', absent: true }],
    ['expect check clean', { kind: 'check', clean: true }],
    ['expect check clipping', { kind: 'check', clean: false, code: 'clipping' }],
    ['expect peak < 0.5', { kind: 'level', what: 'peak', op: '<', value: 0.5 }],
    ['expect error syntax', { kind: 'error', code: 'syntax' }],
  ]
  for (const [text, expected] of cases)
    expect(commands(text)[0], text).toMatchObject({ kind: 'expect', expect: expected })
})

test('wait, speed and reset', () => {
  expect(commands('wait 300\nspeed 2.5\nreset restart').map((c) => c.kind)).toEqual([
    'wait',
    'speed',
    'reset',
  ])
  expect(commands('wait 300')[0]).toMatchObject({ ms: 300 })
})

test('errors are collected with their lines', () => {
  expect(errors('run\nfly away\nrun\nconnect a')).toEqual([
    { line: 2, message: expect.stringContaining('fly') },
    { line: 4, message: expect.stringContaining('connect') },
  ])
})

test('wait and speed must be a number above zero', () => {
  for (const text of ['wait 0', 'wait -5', 'speed 0', 'speed fast', 'wait'])
    expect(errors(text), text).toHaveLength(1)
})

test('an alias that is bound twice is an error', () => {
  expect(errors('add GainNode as g\nadd GainNode as g')).toEqual([
    { line: 2, message: expect.stringContaining('g') },
  ])
})

test('a body that never ends is an error at the line it began', () => {
  expect(errors('run\nsetSource\nconst a = 1\n')).toEqual([
    { line: 2, message: expect.stringContaining('end') },
  ])
})

test('CRLF line endings parse like LF', () => {
  expect(commands('run\r\nsetLines 1 1\r\nx\r\nend\r\n')[1]).toMatchObject({
    step: { code: 'x\n' },
  })
})

test('open editor and close editor are commands of the page', () => {
  expect(commands('open editor\nclose editor').map((c) => c.kind === 'ui' && c.action)).toEqual([
    'open editor',
    'close editor',
  ])
  expect(errors('open window')).toHaveLength(1)
  expect(errors('open')).toHaveLength(1)
})

test('select takes a node, or none', () => {
  expect(commands('select osc')[0]).toEqual({
    line: 1,
    kind: 'page',
    action: { do: 'select', node: 'osc' },
  })
  expect(commands('select none')[0]).toEqual({ line: 1, kind: 'page', action: { do: 'select' } })
  expect(errors('select')[0]!.message).toContain('select')
  expect(errors('select a b')[0]!.message).toContain('select')
})

test('show and hide take the hud, the info or the debug', () => {
  expect(commands('show hud')[0]).toEqual({
    line: 1,
    kind: 'page',
    action: { do: 'hud', show: true },
  })
  expect(commands('hide hud')[0]).toMatchObject({ action: { do: 'hud', show: false } })
  expect(commands('show info')[0]).toMatchObject({ action: { do: 'info', show: true } })
  expect(commands('hide info')[0]).toMatchObject({ action: { do: 'info', show: false } })
  expect(commands('show debug')[0]).toMatchObject({ action: { do: 'debug', show: true } })
  expect(commands('hide debug')[0]).toMatchObject({ action: { do: 'debug', show: false } })
  expect(commands('show flow')[0]).toMatchObject({ action: { do: 'flow', show: true } })
  expect(commands('hide flow')[0]).toMatchObject({ action: { do: 'flow', show: false } })
  expect(commands('show fps')[0]).toMatchObject({ action: { do: 'fps', show: true } })
  expect(errors('show')[0]!.message).toContain('show')
  expect(errors('hide scopes')[0]!.message).toContain('hide')
  expect(errors('show hud now')[0]!.message).toContain('show')
})

test('record takes audio, video or stop', () => {
  for (const text of ['record sound', 'record', 'record video now'])
    expect(errors(text)).toEqual([{ line: 1, message: 'record takes audio, video or stop' }])
})

test('a camera is put at a pose, or flies there in some ms', () => {
  const pose = { x: 1, y: 2, z: 0, reach: 30, tilt: 40, yaw: -5 }
  expect(commands('camera 1 2 0 30 40 -5')).toEqual([
    { line: 1, kind: 'page', action: { do: 'camera', pose } },
  ])
  expect(commands('camera 1 2 0 30 40 -5 over 2500')).toEqual([
    { line: 1, kind: 'page', action: { do: 'camera', pose, over: 2500 } },
  ])
})

test('a flight of the camera needs its time, above zero, after over', () => {
  for (const text of [
    'camera 1 2 0 30 40 -5 over',
    'camera 1 2 0 30 40 -5 over 0',
    'camera 1 2 0 30 40 -5 over soon',
    'camera 1 2 0 30 40 -5 in 2500',
    'camera 1 2 0 30 40',
  ])
    expect(errors(text), text).toHaveLength(1)
})
