import { expect, test } from 'vite-plus/test'
import { argumentsFor, paramNames, rolesOf, TAG } from '../src/roles.ts'

/** A function from its source, as `trace` or a bundler would leave it. */
const make = (source: string) =>
  // eslint-disable-next-line typescript/no-implied-eval
  new Function(`return ${source}`)() as (...args: never[]) => unknown

test('names of parameters of every kind of function', () => {
  expect(paramNames(make('function hit(when, p = { a: 1, b: [2, 3] }) {}'))).toEqual(['when', 'p'])
  expect(paramNames(make('(time, note = f(1, 2), ...rest) => {}'))).toEqual([
    'time',
    'note',
    'rest',
  ])
  expect(paramNames(make('async (a) => {}'))).toEqual(['a'])
  expect(paramNames(make('x => x'))).toEqual(['x'])
  expect(paramNames(make('() => {}'))).toEqual([])
  expect(paramNames(make('({ a }, [b]) => {}'))).toEqual(['', ''])
  // what trace makes of a default
  expect(paramNames(make('function (t, v = __w.n(0, 0.7)) {}'))).toEqual(['t', 'v'])
})

test('roles are those on the function, or else what the names say', () => {
  expect(rolesOf(make('(when, note, accent) => 0'))).toEqual(['time', 'midi', undefined])
  const tagged = make('(a, b) => 0')
  Object.defineProperty(tagged, TAG, { value: { roles: ['time', null], gate: false } })
  expect(rolesOf(tagged)).toEqual(['time', undefined])
})

test('arguments: the unit of the note, and nothing for plain parameters', () => {
  const all = ['time', 'midi', 'hz', 'velocity', 'duration', undefined] as const
  expect(argumentsFor(all, 2, { note: 69, velocity: 0.5, duration: 1 })).toEqual([
    2,
    69,
    440,
    0.5,
    1,
    undefined,
  ])
  expect(argumentsFor(all, 0)).toEqual([0, 60, 261.6255653005986, undefined, 0.3, undefined])
})
