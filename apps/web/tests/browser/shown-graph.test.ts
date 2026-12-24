// What the view shows of the infos: the ones with the text that the running code said.
import { expect, test } from 'vite-plus/test'
import { infoNodes, withEvents } from '@wada-wada/graph'
import { shownGraph } from '../../src/shown-graph.ts'

const code = `/** @info a */ console.info("x")\n`
const graph = withEvents({ nodes: [], edges: [] }, code)
const textOf = (shown: ReturnType<typeof shownGraph>) =>
  shown.nodes.map((n) => [n.id, n.event?.kind === 'info' ? n.event.text : undefined])

test('an info says what the code said, in place of the empty one of the graph', () => {
  expect(textOf(shownGraph(graph, code, [], new Set()))).toEqual([])
  const infos = infoNodes(code, { a: 'hello' })
  expect(textOf(shownGraph(graph, code, [], new Set(), infos))).toEqual([['info:a', 'hello']])
})

test('a deleted info is not shown', () => {
  const infos = infoNodes(code, { a: 'hello' })
  expect(shownGraph(graph, code, [], new Set(['info:a']), infos).nodes).toEqual([])
})
