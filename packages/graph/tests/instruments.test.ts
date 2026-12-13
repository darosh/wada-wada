import { expect, test } from 'vite-plus/test'
import { instrumentsOf } from '../src/index.ts'

const kick = `const ctx = new AudioContext();
/**
 * A one-shot.
 *
 * @instrument
 * @param {number} when  @time
 * @param {typeof params} [p]  a plain argument
 */
function playKick(when, p = params) {}
`

test('a function with @instrument, its roles and no voice', () => {
  const [found, ...rest] = instrumentsOf(kick)
  expect(rest).toEqual([])
  expect(found).toMatchObject({
    name: 'playKick',
    description: 'A one-shot.',
    gate: false,
    line: 9,
    params: [
      { name: 'when', role: 'time', optional: false },
      { name: 'p', role: undefined, optional: true },
    ],
  })
  expect(found!.pitch).toBeUndefined()
  expect(kick.slice(0, found!.end).endsWith('{}')).toBe(true)
})

test('an arrow function that returns a voice is a gate, and a pitch is found', () => {
  const document = `/** @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz  (a note)
 * @param {number} [velocity]  @velocity  0..1
 * @returns {{ release(time: number): void }}
 */
const playPiano = (time, frequency, velocity = 0.7) => ({ release() {} });
`
  const [found] = instrumentsOf(document)
  expect(found).toMatchObject({ name: 'playPiano', gate: true, pitch: 'hz' })
  expect(found!.params.map((p) => p.role)).toEqual(['time', 'hz', 'velocity'])
  expect(found!.params[2]!.optional).toBe(true)
})

test('without a tag the name of a parameter gives the role', () => {
  const [found] = instrumentsOf('/** @instrument */\nfunction hit(when, note, accent) {}')
  expect(found!.params.map((p) => p.role)).toEqual(['time', 'midi', undefined])
  expect(found!.pitch).toBe('midi')
})

test('only a comment right before a function of the top level counts', () => {
  expect(instrumentsOf('/** @instrument */\nconst x = 5;')).toEqual([])
  expect(instrumentsOf('/** @instrument */\nconst a = 1;\nfunction f(time) {}')).toEqual([])
  expect(instrumentsOf('/* @instrument */\nfunction f(time) {}')).toEqual([])
  expect(instrumentsOf('function f() { /** @instrument */\n function g() {} }')).toEqual([])
  expect(instrumentsOf('/** @instrument */\nfunction f(time) {')).toEqual([])
})

test('lines count from the whole document, and other files are not read', () => {
  const document = `/// index.js\n/** @instrument */\nfunction a(time) {}\n/// other.js\n/** @instrument */\nfunction b(time) {}\n`
  expect(instrumentsOf(document).map((i) => [i.name, i.line])).toEqual([['a', 3]])
})
