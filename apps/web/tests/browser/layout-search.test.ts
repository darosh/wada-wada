// The search for a layout in the page: what is shown while it runs, and what is kept.
import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'
import type { Optimization } from '../../src/layout-ga/client.ts'
import { LayoutSearch, type SearchContext } from '../../src/layout-search.svelte.ts'

const hoisted = vi.hoisted(() => ({
  problem: vi.fn(() => ({ problem: true }) as unknown),
  update: undefined as undefined | ((state: Optimization) => void),
  cancel: vi.fn(),
}))

vi.mock('@wada-wada/ui-3d', () => ({ layoutProblem: hoisted.problem }))
vi.mock('../../src/layout-ga/client.ts', () => ({
  optimizeLayout: (_: unknown, update: (state: Optimization) => void) => {
    hoisted.update = update
    return { cancel: hoisted.cancel }
  },
}))

const state = (cost: number, cells: Record<string, [number, number]>): Optimization =>
  ({ overall: { cost, cells }, from: 100, done: false }) as never

function setup(options: { linked?: boolean; noView?: boolean } = {}) {
  const view = {
    cells: vi.fn(() => ({ a: [0, 0] }) as Record<string, [number, number]>),
    preview: vi.fn(),
  }
  const workspace = { code: 'one', selected: ['a'] }
  const apply = vi.fn(() => true)
  const context = {
    workspace,
    view: () => (options.noView ? undefined : view),
    graph: () => ({ nodes: [], edges: [] }),
    linked: () => options.linked ?? true,
    apply,
  } as never as SearchContext
  return { search: new LayoutSearch(context), view, workspace, apply }
}

beforeEach(() => {
  vi.useFakeTimers()
  hoisted.update = undefined
  hoisted.cancel.mockClear()
  hoisted.problem.mockClear()
  // the clock of the page starts at 0 with fake timers, and a first showing is not waited for
  vi.advanceTimersByTime(10_000)
})
afterEach(() => vi.useRealTimers())

test('it does not start without a view, or when the code and the graph differ', () => {
  setup({ noView: true }).search.start()
  expect(hoisted.update).toBeUndefined()
  const unlinked = setup({ linked: false })
  unlinked.search.start()
  expect(unlinked.search.running).toBe(false)
})

test('it starts once, keeping the selected nodes in place', () => {
  const { search } = setup()
  search.start()
  expect(search.running).toBe(true)
  expect(hoisted.problem).toHaveBeenCalledWith({ nodes: [], edges: [] }, { a: [0, 0] }, ['a'])
  const update = hoisted.update
  search.start()
  expect(hoisted.update).toBe(update)
})

test('it is stale when the code is not the one that was searched', () => {
  const { search, workspace } = setup()
  expect(search.stale).toBe(false)
  search.start()
  expect(search.stale).toBe(false)
  workspace.code = 'two'
  expect(search.stale).toBe(true)
})

test('a better layout is shown at once the first time, and not more often than every 150 ms', () => {
  const { search, view } = setup()
  search.start()
  hoisted.update!(state(90, { a: [1, 0] }))
  expect(view.preview).toHaveBeenCalledWith({ a: [1, 0] })
  expect(search.run?.overall.cost).toBe(90)

  // sooner than that it waits, and shows the newest
  hoisted.update!(state(80, { a: [2, 0] }))
  hoisted.update!(state(70, { a: [3, 0] }))
  expect(view.preview).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(200)
  expect(view.preview).toHaveBeenCalledTimes(2)
  expect(view.preview).toHaveBeenLastCalledWith({ a: [3, 0] })
})

test('what is not better shows nothing', () => {
  const { search, view } = setup()
  search.start()
  const first = state(90, { a: [1, 0] })
  hoisted.update!(first)
  view.preview.mockClear()
  hoisted.update!({ ...first, progress: 0.5 } as never)
  vi.advanceTimersByTime(500)
  expect(view.preview).not.toHaveBeenCalled()
})

test('cancel puts the nodes back and ends the search', () => {
  const { search, view } = setup()
  search.start()
  hoisted.update!(state(90, { a: [1, 0] }))
  hoisted.update!(state(80, { a: [2, 0] }))
  search.cancel()
  expect(hoisted.cancel).toHaveBeenCalledOnce()
  expect(search.run).toBeUndefined()
  expect(search.running).toBe(false)
  expect(view.preview).toHaveBeenLastCalledWith()
  // the waiting one is not shown afterwards
  view.preview.mockClear()
  vi.advanceTimersByTime(500)
  expect(view.preview).not.toHaveBeenCalled()
})

test('keep writes the best layout as one edit, and leaves the panel', () => {
  const { search, view, apply } = setup()
  search.start()
  hoisted.update!(state(90, { a: [1, 0] }))
  view.cells.mockReturnValue({ a: [1, 0] })
  search.keep()
  expect(hoisted.cancel).toHaveBeenCalledOnce()
  expect(apply).toHaveBeenCalledWith({ type: 'place', cells: { a: [1, 0] } })
  expect(search.run).toBeDefined()
  search.close()
  expect(search.run).toBeUndefined()
})

test('keep writes nothing when no node moved, or nothing was found', () => {
  const { search, view, apply } = setup()
  search.start()
  hoisted.update!(state(90, { a: [0, 0] }))
  search.keep()
  expect(apply).not.toHaveBeenCalled()
  expect(view.preview).toHaveBeenCalledWith({ a: [0, 0] })

  const other = setup()
  other.search.start()
  other.search.keep()
  expect(other.apply).not.toHaveBeenCalled()
})
