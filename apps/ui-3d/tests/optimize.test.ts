import { describe, expect, it } from 'vite-plus/test'
import { layoutProblem } from '../src/optimize.ts'
import { edge, node } from './graph.ts'

describe('layoutProblem', () => {
  it('gives the groups of the outlines, linked or not', () => {
    const problem = layoutProblem(
      {
        nodes: [
          { ...node('synth'), members: ['osc', 'amp'] },
          node('osc'),
          node('amp'),
          node('other'),
        ],
        edges: [edge('other', 'synth')],
      },
      {},
    )
    expect(problem.groups).toEqual([['synth', 'osc', 'amp']])
  })

  it('keeps the selected nodes where they are, unless that is all of them', () => {
    const graph = { nodes: [node('a'), node('b')], edges: [] }
    const cells: Record<string, [number, number]> = { a: [1, 2], b: [3, 4] }
    const kept = layoutProblem(graph, cells, ['a']).nodes
    expect(kept[0]).toMatchObject({ id: 'a', fixed: true, at: [1, 2] })
    expect(kept[1]!.fixed).toBeUndefined()
    expect(layoutProblem(graph, cells, ['a', 'b']).nodes.some((n) => n.fixed)).toBe(false)
  })
})
