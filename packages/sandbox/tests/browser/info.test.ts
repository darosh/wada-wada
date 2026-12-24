// What tagged `console.info` calls say, as `live().says`.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vite-plus/test'
import { connect, live, reset, run } from './frame-harness.ts'

beforeAll(() => connect())
// the traced code prints as console.info would: keep that out of the test output
beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => undefined)
})
afterEach(async () => {
  vi.restoreAllMocks()
  await reset()
})
afterAll(async () => {
  await reset()
})

const says = async () => (await live()).says

test('a tagged call says its arguments, as console.info would print them', async () => {
  await run('/** @info a */ console.info("hi", 3, { n: 1 }, undefined)\nconsole.info("plain")', {
    warmup: true,
  })
  expect(await says()).toEqual({ a: 'hi 3 {"n":1} undefined' })
})

test('the latest call of an id wins, and ids are apart', async () => {
  await run(
    '/** @info a */ console.info("one")\n/** @info b */ console.info("b")\n/** @info a */ console.info("two")',
    { warmup: true },
  )
  expect(await says()).toEqual({ a: 'two', b: 'b' })
})

test('a call in a timer says again', async () => {
  await run('let i = 0\nsetInterval(() => { /** @info t */ console.info("tick", ++i) }, 10)', {
    warmup: true,
  })
  await vi.waitFor(async () => expect((await says()).t).toMatch(/^tick [2-9]/))
})

test('no arguments say an empty text, and a circular object does not throw', async () => {
  await run(
    '/** @info a */ console.info()\nconst o = {}; o.self = o\n/** @info c */ console.info(o)',
    {
      warmup: true,
    },
  )
  const found = await says()
  expect(found.a).toBe('')
  expect(typeof found.c).toBe('string')
})

test('a new run forgets what was said', async () => {
  await run('/** @info a */ console.info("old")', { warmup: true })
  await reset()
  await run('const x = 1', { warmup: true })
  expect(await says()).toEqual({})
})
