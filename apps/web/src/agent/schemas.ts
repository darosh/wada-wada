// The tools of the API with their input, told once for `describe()` and for WebMCP.
import type { ActionSchema } from './types.ts'

export const tools: ActionSchema[] = [
  {
    name: 'describe',
    description:
      'What this app is: the file format, the tools with their input, and what is on or off now. Call it first.',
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
      properties: { steps: { type: 'array', items: { type: 'object' } } },
      required: ['steps'],
      additionalProperties: false,
    },
  },
  {
    name: 'query',
    description: 'Finds nodes, node types that can be added, instruments or examples.',
    input: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        kind: { enum: ['node', 'nodeType', 'instrument', 'example'] },
        from: { type: 'integer', minimum: 0 },
      },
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
