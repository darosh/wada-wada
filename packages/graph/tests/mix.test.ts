import { describe, expect, test } from 'vite-plus/test'
import {
  mixable,
  mixGroups,
  mixMarks,
  mixOf,
  nodesOf,
  soloToggled,
  stateIn,
  toggled,
  type Cable,
  type Graph,
  type Mix,
} from '../src/index.ts'

/** `a>b` is audio, `a~b` goes into a parameter of b. */
const cables = (...list: string[]): Cable[] =>
  list.map((text) => {
    const [from, to] = text.split(/[>~]/) as [string, string]
    return { from, to, param: text.includes('~') ? 'value' : undefined }
  })

/** The cables that stay open. */
function open(list: string[], { muted = [], soloed = [] }: Partial<Pick<Mix, 'muted' | 'soloed'>>) {
  const all = cables(...list)
  const mix = mixOf(all, { muted, soloed }, ['out'])
  return list.filter((_, i) => mix.open(all[i]!))
}

describe('mute', () => {
  test('closes what goes out of the node', () => {
    expect(open(['a>b', 'b>out', 'c>out'], { muted: [['a']] })).toEqual(['b>out', 'c>out'])
  })

  test('of a destination closes what goes into it', () => {
    expect(open(['a>out', 'a>b', 'c>out'], { muted: [['out']] })).toEqual(['a>b'])
  })

  test('a group keeps the cables inside it', () => {
    expect(open(['x>t', 't>amp', 'amp>out'], { muted: [['t', 'amp']] })).toEqual(['x>t', 't>amp'])
  })
})

describe('solo', () => {
  const chain = ['osc>filter', 'filter>reverb', 'reverb>out', 'osc>out', 'noise>out']

  test('keeps the paths into and out of the node, and no dry cable beside it', () => {
    expect(open(chain, { soloed: [['reverb']] })).toEqual([
      'osc>filter',
      'filter>reverb',
      'reverb>out',
    ])
  })

  test('of a source keeps all that it goes through', () => {
    expect(open(chain, { soloed: [['osc']] })).toEqual([
      'osc>filter',
      'filter>reverb',
      'reverb>out',
      'osc>out',
    ])
  })

  test('several add up', () => {
    expect(open(chain, { soloed: [['reverb'], ['noise']] })).toContain('noise>out')
    expect(open(chain, { soloed: [['reverb'], ['noise']] })).not.toContain('osc>out')
  })

  test('mute wins over solo', () => {
    expect(open(chain, { soloed: [['reverb']], muted: [['filter']] })).toEqual([
      'osc>filter',
      'reverb>out',
    ])
  })

  test('keeps the modulators on the way, and what feeds them', () => {
    const list = ['osc>amp', 'amp>bus', 'bus>out', 'lfo>depth', 'depth~bus', 'lfo2~amp', 'x>out']
    expect(open(list, { soloed: [['osc']] })).toEqual(list.slice(0, -1))
  })

  test('of a modulator keeps what it modulates, with its inputs', () => {
    const list = ['osc>amp', 'amp>out', 'lfo>depth', 'depth~amp', 'x>out']
    expect(open(list, { soloed: [['lfo']] })).toEqual(list.slice(0, -1))
  })

  test('of what is heard does not bring along what it only modulates', () => {
    const list = ['kick>out', 'kick~duck', 'bass>duck', 'duck>out']
    const mix = mixOf(cables(...list), { muted: [], soloed: [['kick']] }, ['out'])
    expect(open(list, { soloed: [['kick']] })).not.toContain('bass>duck')
    expect(mix.silenced('bass')).toBe(true)
  })

  test('works through a loop', () => {
    const list = ['osc>delay', 'delay>fb', 'fb>delay', 'delay>out', 'x>out']
    expect(open(list, { soloed: [['fb']] })).toEqual(list.slice(0, -1))
  })

  test('tells which nodes it silences', () => {
    const mix = mixOf(cables(...chain), { muted: [], soloed: [['reverb']] }, ['out'])
    expect(['osc', 'filter', 'reverb', 'out', 'noise'].filter((n) => mix.silenced(n))).toEqual([
      'noise',
    ])
  })

  test('without one nothing is silenced', () => {
    const mix = mixOf(cables(...chain), { muted: [['osc']], soloed: [] }, ['out'])
    expect(mix.silenced('noise')).toBe(false)
  })
})

const node = (id: string, type = 'GainNode', members?: string[]) => ({
  id,
  key: `k:${id}`,
  type,
  members,
  instances: { created: 1, alive: 1, started: 0, ended: 0 },
  params: {},
  props: {},
})
describe('of a graph', () => {
  const graph: Graph = {
    nodes: [
      node('trem', 'Tremolo', ['amp']),
      node('amp'),
      node('other'),
      node('keys', 'Keyboard'),
      node('destination', 'AudioDestinationNode'),
    ],
    edges: [],
  }

  test('a node seen before is still known, unless it is renamed or its key is taken', () => {
    const later = node('voice')
    const renamed = { ...node('osc'), key: 'k:other' }
    const moved = { ...node('gone'), key: 'k:amp' }
    const seen = [later, renamed, moved, node('trem')]
    expect(nodesOf(graph, seen).map((n) => n.id)).toEqual([
      ...graph.nodes.map((n) => n.id),
      'voice',
    ])
  })

  test('the view marks the soloed with their parts', () => {
    expect(mixMarks(graph, new Set(), new Set(['trem'])).soloed).toEqual(['trem', 'amp'])
  })

  test('event nodes are not mixed', () => {
    expect(mixable(graph)).toEqual(['trem', 'amp', 'other', 'destination'])
  })

  test('a group has the parts of a composite, and no id that is gone', () => {
    expect(mixGroups(graph, new Set(['trem', 'gone']), new Set(['gone']), (n) => n.key)).toEqual({
      muted: [['k:trem', 'k:amp']],
      soloed: [],
      bypassed: [],
    })
  })

  test('a press switches a mixed selection on, and then all off', () => {
    const one = new Set(['amp'])
    expect(stateIn(one, ['amp', 'other'])).toBe('mixed')
    const both = toggled(one, ['amp', 'other'])
    expect(stateIn(both, ['amp', 'other'])).toBe('on')
    expect(toggled(both, ['amp', 'other']).size).toBe(0)
    expect(stateIn(both, [])).toBe('off')
  })
})

describe('an exclusive solo', () => {
  const soloed = new Set(['a', 'b'])

  test('takes the place of the others, with all of the selection', () => {
    expect([...soloToggled(soloed, ['c'], true)]).toEqual(['c'])
    expect([...soloToggled(soloed, ['b', 'c'], true)]).toEqual(['b', 'c'])
  })

  test('is taken off like any other', () => {
    expect([...soloToggled(new Set(['c']), ['c'], true)]).toEqual([])
    expect([...soloToggled(soloed, ['a'], true)]).toEqual(['b'])
  })

  test('not asked for, a solo is added to the others', () => {
    expect([...soloToggled(soloed, ['c'], false)]).toEqual(['a', 'b', 'c'])
  })
})
