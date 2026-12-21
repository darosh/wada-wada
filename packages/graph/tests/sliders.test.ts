import { expect, test } from 'vite-plus/test'
import {
  applyChanges,
  editChanges,
  eventsOf,
  isMetaEdit,
  readMeta,
  sliderEdit,
  sliderReads,
  sliderUse,
  withEvents,
  type Edit,
  type Graph,
  type GraphNode,
} from '../src/index.ts'

const code = `const ctx = new AudioContext()
const width = new ConstantSourceNode(ctx, { offset: 1 })
`
const at = code.indexOf('new ConstantSourceNode')
const width: GraphNode = {
  id: 'width',
  key: 'width',
  type: 'ConstantSourceNode',
  instances: { created: 1, alive: 1, started: 0, ended: 0 },
  source: {
    file: 'index.js',
    start: at,
    end: code.indexOf('})', at) + 2,
    line: 2,
    kind: 'new',
    variable: 'width',
    literals: [],
  },
  params: {},
  props: {},
}
const graphOf = (document: string): Graph => withEvents({ nodes: [width], edges: [] }, document)
const edited = (document: string, edit: Edit) =>
  applyChanges(document, editChanges(document, graphOf(document), edit))
const sliders = (document: string) => readMeta(document).meta!.sliders

const added = () => edited(code, { type: 'add', nodeType: 'Slider' })
const connect: Extract<Edit, { type: 'connect' }> = {
  type: 'connect',
  from: 'slider:slider',
  to: 'width',
  param: 'offset',
  range: [0, 2],
}
const connected = () => edited(added(), connect)

test('a parameter slider is added to the block', () => {
  expect(sliders(added())).toEqual({ slider: {} })
  expect(graphOf(added()).nodes.at(-1)).toMatchObject({
    id: 'slider:slider',
    type: 'Slider',
    event: { kind: 'slider', min: 0, max: 1, step: 0.01 },
  })
})

test('it is connected to a parameter, with its range', () => {
  const next = connected()
  expect(sliders(next)!.slider).toEqual({ to: 'width', param: 'offset', min: 0, max: 2 })
  expect(graphOf(next).edges).toContainEqual(
    expect.objectContaining({
      from: 'slider:slider',
      to: 'width',
      param: 'offset',
      kind: 'control',
    }),
  )
  expect(next.split('/* @wada')[0]).toBe(code + '\n')
})

test('a cable goes to a parameter, and a second takes the place of the first', () => {
  expect(() => edited(added(), { type: 'connect', from: 'slider:slider', to: 'width' })).toThrow(
    'parameter',
  )
  const next = edited(connected(), { ...connect, param: 'other', range: [1, 3] })
  expect(sliders(next)!.slider).toEqual({ to: 'width', param: 'other', min: 1, max: 3 })
})

test('its value is the parameter of its target', () => {
  const edit = { type: 'setParam', node: 'slider:slider', param: 'value', value: 0.5 } as const
  expect(sliderEdit(graphOf(connected()), edit)).toEqual({
    type: 'setParam',
    node: 'width',
    param: 'offset',
    value: 0.5,
  })
  expect(sliderEdit(graphOf(added()), edit)).toBe(edit)
})

test('the ends of the range are kept in the block', () => {
  const set = (param: string, value: number) =>
    edited(connected(), { type: 'setParam', node: 'slider:slider', param, value })
  expect(sliders(set('max', 5))!.slider).toMatchObject({ min: 0, max: 5 })
  expect(sliders(set('min', -1))!.slider).toMatchObject({ min: -1, max: 2 })
  expect(() => set('min', 2)).toThrow('below')
})

test('a broken range is 0 to 1', () => {
  const next = added().replace('"slider":{}', '"slider":{"min":1,"max":1,"step":-1}')
  expect(graphOf(next).nodes.at(-1)!.event).toMatchObject({ min: 0, max: 1, step: 0.01 })
})

test('disconnecting and deleting leave no target', () => {
  const edge = 'slider:slider>width.offset'
  expect(sliders(edited(connected(), { type: 'disconnect', edge }))!.slider).toEqual({
    min: 0,
    max: 2,
  })
  expect(sliders(edited(connected(), { type: 'delete', node: 'slider:slider' }))).toBeUndefined()
  expect(sliders(edited(connected(), { type: 'delete', node: 'width' }))!.slider).toEqual({
    min: 0,
    max: 2,
  })
})

test('nothing goes into a slider', () => {
  expect(() => edited(added(), { type: 'connect', from: 'width', to: 'slider:slider' })).toThrow()
})

test('edits of the block work while the code is not run, but not of the value', () => {
  expect(isMetaEdit({ type: 'add', nodeType: 'Slider' })).toBe(true)
  expect(isMetaEdit(connect)).toBe(true)
  const set = { type: 'setParam', node: 'slider:slider', value: 1 } as const
  expect(isMetaEdit({ ...set, param: 'max' })).toBe(true)
  expect(isMetaEdit({ ...set, param: 'value' })).toBe(false)
})

const rooted = `/** @slider 24 60 1 */
const root = 40
`

test('a const with @slider is a Variable slider', () => {
  expect(eventsOf(rooted).nodes[0]).toMatchObject({
    id: 'slider:root',
    type: 'Slider',
    event: { kind: 'slider', variable: 'root', value: 40, min: 24, max: 60, step: 1 },
  })
})

test('its number is rewritten, and may be negative', () => {
  const next = edited(rooted, { type: 'setParam', node: 'slider:root', param: 'value', value: 43 })
  expect(next).toBe(rooted.replace('40', '43'))
  const low = '/** @slider -1 1 */\nconst pan = -0.5\n'
  expect(eventsOf(low).nodes[0]!.event).toMatchObject({ value: -0.5, min: -1, max: 1 })
  expect(
    edited(low, { type: 'setParam', node: 'slider:pan', param: 'value', value: 0.25 }),
  ).toContain('const pan = 0.25')
})

test.each([
  '/** @slider 0 1 */\nlet a = 1\n',
  '/** @slider 0 1 */\nvar a = 1\n',
  '/** @slider 0 1 */\nconst a = b\n',
  '/** @slider 0 1 */\n\nconst a = 1\n',
  'function f() {\n  /** @slider 0 1 */\n  const a = 1\n}\n',
  '/** @slider 5 5 */\nconst a = 1\n',
  '/** @slider 0 1 0 */\nconst a = 1\n',
])('makes no slider: %j', (text) => expect(eventsOf(text).nodes).toEqual([]))

test('a Variable slider is removed in the code, and takes no cable', () => {
  expect(() => edited(rooted, { type: 'delete', node: 'slider:root' })).toThrow('in the code')
  expect(() =>
    edited(rooted + code, {
      type: 'connect',
      from: 'slider:root',
      to: 'width',
      param: 'offset',
    }),
  ).toThrow('slider')
})

test('a Parameter slider takes a name that no variable and no slider has', () => {
  const text = code + 'const slider = 1\n/** @slider 0 1 */\nconst slider2 = 1\n'
  const next = edited(text, { type: 'add', nodeType: 'Slider' })
  expect(Object.keys(sliders(next)!)).toEqual(['slider3'])
  expect(graphOf(next).nodes.map((n) => n.id)).toEqual([
    'width',
    'slider:slider2',
    'slider:slider3',
  ])
})

test.each([
  ['setInterval(() => use(root), 250)', 'live'],
  ['const x = root * 2', 'once'],
  ['list.map(() => root)', 'once'],
  ['list.forEach(function () { use(root) })', 'once'],
  ['Array.from({ length: 2 }, () => root)', 'once'],
  [';(() => use(root))()', 'once'],
  ['setInterval(() => list.forEach(() => use(root)), 1)', 'live'],
  ['function hit() { use(root) }', 'live'],
  ['new GainNode(ctx, { gain: root })', 'live'],
  ['amp.gain.value = root', 'live'],
  ['amp.gain.value = root / 2', 'once'],
])('%s is %s', (line, use) => expect(sliderUse(rooted + line, 'root')).toBe(use))

test('a read that runs later is no param that has to be set', () => {
  const later = `${rooted}setInterval(() => { amp.gain.value = root }, 1)\n`
  expect(sliderReads(later, 'root')).toEqual({ params: 0, once: false })
  expect(sliderReads(`${rooted}amp.gain.value = root\n`, 'root')).toEqual({
    params: 1,
    once: false,
  })
})
