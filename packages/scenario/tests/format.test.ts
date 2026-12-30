import { expect, test } from 'vite-plus/test'
import { formatPage, formatStep, parse, type PageAction, type Step } from '../src/index.ts'

const samples: [Step, string?][] = [
  [{ action: 'add', nodeType: 'GainNode' }],
  [{ action: 'add', nodeType: 'GainNode' }, '$g'],
  [{ action: 'connect', from: 'osc', to: '$g' }],
  [{ action: 'connect', from: 'lfo', to: 'osc', param: 'frequency' }],
  [{ action: 'disconnect', edge: 'osc>destination' }],
  [{ action: 'delete', node: 'clip:my clip' }],
  [{ action: 'group', name: 'a b', members: ['x', 'y'] }],
  [{ action: 'ungroup', name: 'a b' }],
  [{ action: 'newFile' }],
  [{ action: 'undo' }],
  [{ action: 'run' }],
  [{ action: 'stop' }],
  [{ action: 'setParam', node: 'osc', param: 'frequency', value: 330 }],
  [{ action: 'setParam', node: 'osc', param: 'detune', value: -0.5 }],
  [{ action: 'setProp', node: 'osc', prop: 'type', value: 'square' }],
  [{ action: 'setTip', node: 'tip:main', text: 'Mind the gap' }],
  [{ action: 'setTip', node: 'tip:main', text: '' }],
  [{ action: 'setTip', node: 'tip:main', text: '#1' }],
  [{ action: 'setParam', node: 'osc', param: 'detune', value: 1e-7 }],
  [{ action: 'setParam', node: 'osc', param: 'detune', value: -2.5e-8 }],
  [{ action: 'setProp', node: 'osc', prop: 'a', value: 1e-7 }],
  [{ action: 'setProp', node: 'osc', prop: 'a', value: '3' }],
  [{ action: 'setProp', node: 'osc', prop: 'a', value: 'true' }],
  [{ action: 'setProp', node: 'osc', prop: 'a', value: 'a b' }],
  [{ action: 'setProp', node: 'osc', prop: 'a', value: '#x' }],
  [{ action: 'setProp', node: 'osc', prop: 'a', value: true }],
  [{ action: 'move', node: 'osc', cell: [1, -2] }],
  [{ action: 'move', node: 'osc', cell: [1, -2, 1] }],
  [{ action: 'mute', node: 'osc', on: true }],
  [{ action: 'bypass', node: 'f', on: false }],
  [{ action: 'solo', node: 'osc', on: true }],
  [{ action: 'clip', node: 'clip:a', state: 'start' }],
  [{ action: 'play', instrument: 'pluck' }],
  [{ action: 'play', instrument: 'pluck', note: 60 }],
  [{ action: 'setLines', from: 1, to: 2, code: 'a\n' }],
  [{ action: 'setSource', code: 'class A { #x = 1 }\n\n  b()\n' }],
  [{ action: 'setSource', code: '' }],
]

test('formatStep is the inverse of parse', () => {
  for (const [step, as] of samples) {
    const text = formatStep(step, as)
    const parsed = parse(text)
    expect(parsed, text).toMatchObject({ ok: true })
    if (!parsed.ok) continue
    expect(parsed.scenario.commands, text).toHaveLength(1)
    const [command] = parsed.scenario.commands
    expect(command, text).toMatchObject({ kind: 'step', ...(as ? { as } : {}) })
    expect(command!.kind === 'step' && command!.step, text).toEqual(step)
  }
})

test('formatStep refuses what a file cannot hold', () => {
  expect(() => formatStep({ action: 'setSource', code: 'a\n  end \n' })).toThrow(/end/)
  expect(() => formatStep({ action: 'ungroup', name: 'a"b' })).toThrow(/"/)
})

const pages: PageAction[] = [
  { do: 'theme', name: 'neon' },
  { do: 'camera', pose: { x: 1.5, y: -2, z: 0, reach: 312.125, tilt: 45, yaw: -10 } },
  {
    do: 'camera',
    pose: { x: 1.5, y: -2, z: 0, reach: 312.125, tilt: 45, yaw: -10 },
    over: 2500,
  },
  { do: 'screenshot' },
  { do: 'screenshot', name: 'first shot' },
  { do: 'record', mode: 'audio' },
  { do: 'record', mode: 'video' },
  { do: 'record', mode: 'stop' },
  { do: 'loadExample', name: 'cs-80' },
  { do: 'select', node: 'a>b' },
  { do: 'select', node: 'tip:my tip' },
  { do: 'select' },
  { do: 'hud', show: true },
  { do: 'hud', show: false },
  { do: 'info', show: true },
  { do: 'info', show: false },
  { do: 'debug', show: true },
  { do: 'debug', show: false },
  { do: 'flow', show: true },
]

test.each(pages)('a page command is read back as it was written: %o', (action) => {
  const parsed = parse(formatPage(action))
  expect(parsed.ok && parsed.scenario.commands).toEqual([{ line: 1, kind: 'page', action }])
})
