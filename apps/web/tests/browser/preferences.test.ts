// What is kept in the browser for the next visit, and what is not believed when it is read.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import {
  recall,
  recallOutput,
  recallScript,
  remember,
  rememberOutput,
  rememberScript,
  type Preferences,
} from '../../src/preferences.ts'

const all: Preferences = {
  names: true,
  types: false,
  labels: true,
  balls: false,
  grid: true,
  info: false,
  wave: true,
  history: false,
  spectrum: true,
  stereo: false,
  loudness: true,
  midi: false,
  fps: true,
  autopilot: true,
  autopilotFx: true,
  autopilotSelects: true,
  exclusiveSolo: false,
  silentAgent: true,
  pen: false,
  midiFidelity: 0.8,
  theme: 'night',
}

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

test('the choices of the view come back as they were kept', () => {
  remember(all)
  expect(recall(['night', 'day'])).toEqual(all)
})

test('what is of the wrong kind or out of range is left out', () => {
  localStorage.setItem(
    'wada-wada:view',
    JSON.stringify({ names: 'yes', grid: true, midiFidelity: 2, theme: 'gone' }),
  )
  expect(recall(['night'])).toEqual({ grid: true })
  localStorage.setItem('wada-wada:view', JSON.stringify({ midiFidelity: 0.6, theme: 'night' }))
  expect(recall(['night'])).toEqual({ midiFidelity: 0.6, theme: 'night' })
})

test('what is no object or no JSON gives nothing', () => {
  expect(recall([])).toEqual({})
  localStorage.setItem('wada-wada:view', 'null')
  expect(recall([])).toEqual({})
  localStorage.setItem('wada-wada:view', '{not json')
  expect(recall([])).toEqual({})
})

test('the script comes back with its file name, if both are text', () => {
  expect(recallScript()).toBeUndefined()
  rememberScript('play()', 'tune.js')
  expect(recallScript()).toEqual({ code: 'play()', filename: 'tune.js' })
  localStorage.setItem('wada-wada:script', JSON.stringify({ code: 1, filename: 'a' }))
  expect(recallScript()).toBeUndefined()
  localStorage.setItem('wada-wada:script', 'null')
  expect(recallScript()).toBeUndefined()
  localStorage.setItem('wada-wada:script', '{')
  expect(recallScript()).toBeUndefined()
})

test('the output device is kept by its name, and forgotten with none', () => {
  expect(recallOutput()).toBeUndefined()
  rememberOutput('Speakers')
  expect(recallOutput()).toBe('Speakers')
  rememberOutput(undefined)
  expect(recallOutput()).toBeUndefined()
  localStorage.setItem('wada-wada:output', JSON.stringify({ label: 3 }))
  expect(recallOutput()).toBeUndefined()
  localStorage.setItem('wada-wada:output', '{')
  expect(recallOutput()).toBeUndefined()
})

test('a storage that refuses is no error', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('full')
  })
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
    throw new Error('off')
  })
  expect(() => remember(all)).not.toThrow()
  expect(() => rememberScript('a', 'b')).not.toThrow()
  expect(() => rememberOutput('x')).not.toThrow()
  expect(() => rememberOutput(undefined)).not.toThrow()
})
