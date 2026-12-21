import { expect, test } from 'vite-plus/test'
import {
  applyChanges,
  editChanges,
  isMetaEdit,
  readMeta,
  sliderEdit,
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
