// The tools of the API with their input, told once for `describe()` and for WebMCP.
import type { ActionSchema } from './types.ts'

const text = { type: 'string' }
const step = <T extends Record<string, unknown>>(
  action: string,
  properties: T,
  required: string[],
) => ({
  type: 'object' as const,
  properties: { action: { const: action }, ...properties },
  required: ['action', ...required],
  additionalProperties: false,
})

/**
 * The steps of `act`. A node is its id or its name. Properties are `{ type }` of JSON Schema,
 * which `act` uses to see that a step has what it needs.
 */
export const stepSchemas = [
  step(
    'add',
    {
      nodeType: text,
      cell: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 3 },
      floor: { type: 'integer' },
    },
    ['nodeType'],
  ),
  step('connect', { from: text, to: text, param: text }, ['from', 'to']),
  step('disconnect', { edge: text }, ['edge']),
  step('delete', { node: text }, ['node']),
  step('setParam', { node: text, param: text, value: { type: 'number' } }, [
    'node',
    'param',
    'value',
  ]),
  step('setProp', { node: text, prop: text, value: {} }, ['node', 'prop', 'value']),
  step('setTip', { node: text, text: { type: 'string' } }, ['node', 'text']),
  step(
    'move',
    { node: text, cell: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 3 } },
    ['node', 'cell'],
  ),
  step('group', { name: text, members: { type: 'array', items: text } }, ['name', 'members']),
  step('ungroup', { name: text }, ['name']),
  step('setSource', { code: text }, ['code']),
  step(
    'setLines',
    { from: { type: 'integer', minimum: 1 }, to: { type: 'integer', minimum: 0 }, code: text },
    ['from', 'to', 'code'],
  ),
  step('importMidi', { base64: text, fidelity: { type: 'number', minimum: 0.5, maximum: 1 } }, [
    'base64',
  ]),
  step('newFile', {}, []),
  step('undo', {}, []),
  step('run', {}, []),
  step('stop', {}, []),
  step(
    'play',
    {
      instrument: text,
      note: { type: 'number' },
      velocity: { type: 'number' },
      seconds: { type: 'number' },
    },
    ['instrument'],
  ),
  step('clip', { node: text, state: { enum: ['start', 'stop'] } }, ['node', 'state']),
  step('transport', { node: text, state: { enum: ['play', 'stop'] }, bpm: { type: 'number' } }, [
    'node',
  ]),
  step('mute', { node: text, on: { type: 'boolean' } }, ['node', 'on']),
  step('bypass', { node: text, on: { type: 'boolean' } }, ['node', 'on']),
  step('solo', { node: text, on: { type: 'boolean' } }, ['node', 'on']),
]

export const tools: ActionSchema[] = [
  {
    name: 'describe',
    description:
      'What this app is: the address of the file format to read, the tools with their input, and what is on or off now. Call it first.',
    input: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'snapshot',
    description:
      'The document text, the nodes with their parameters and places, the cables, errors and whether it plays.',
    input: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, description: 'The most nodes to list.' },
        document: {
          type: 'boolean',
          description: 'false leaves the text out: read it with query kind line.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'act',
    description:
      'Makes changes, one step after the other. A failed step stops the rest, the ones before it stay.',
    input: {
      type: 'object',
      properties: { steps: { type: 'array', items: { oneOf: stepSchemas } } },
      required: ['steps'],
      additionalProperties: false,
    },
  },
  {
    name: 'query',
    description:
      'Finds nodes, node types that can be added, instruments, examples, or lines of the document (the id is the line number).',
    input: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        kind: { enum: ['node', 'nodeType', 'instrument', 'example', 'line'] },
        from: { type: 'integer', minimum: 0 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'optimize',
    description:
      'Turns a list of notes into the shortest mini-notation that plays them: the grid is found, near repeats are made exact, and repeats become *, !, <> and []*. Gives the text of play() and pattern(), an array when voices overlap. Changes nothing.',
    input: {
      type: 'object',
      properties: {
        notes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              at: {
                type: 'number',
                minimum: 0,
                description: 'Quarter notes from the start of the first bar.',
              },
              length: { type: 'number', exclusiveMinimum: 0, description: 'In quarter notes.' },
              note: {
                description: 'A MIDI number 0 to 127, or a name such as "c4", "f#3", "bb2".',
              },
            },
            required: ['at', 'length', 'note'],
            additionalProperties: false,
          },
        },
        quartersPerBar: { type: 'integer', minimum: 1, maximum: 12, description: 'Default 4.' },
        bars: { type: 'integer', minimum: 1, maximum: 1000 },
        fidelity: {
          type: 'number',
          minimum: 0.5,
          maximum: 1,
          description: 'Share of the notes that must stay. Default 0.95.',
        },
      },
      required: ['notes'],
      additionalProperties: false,
    },
  },
  {
    name: 'observe',
    description:
      'Measures the sound for a while, as numbers: peak, level, clipping, stereo, bands.',
    input: {
      type: 'object',
      properties: {
        seconds: { type: 'number', minimum: 0.1, maximum: 5 },
        nodes: { type: 'array', items: { type: 'string' } },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'check',
    description: 'Measures the sound and says what is wrong with it, such as clipping or silence.',
    input: { type: 'object', properties: {}, additionalProperties: false },
  },
]
