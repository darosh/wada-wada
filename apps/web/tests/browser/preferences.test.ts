// What is kept in the browser for the next visit, and what is not believed when it is read.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import {
  recall,
  recallOutputs,
  recallScript,
  remember,
  rememberOutputs,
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
  flowFx: true,
  recorder: false,
  offline: false,
  autopilotSelects: true,
  exclusiveSolo: false,
  silentAgent: true,
  diagnose: true,
  fadeOut: false,
  antialias: true,
  pen: false,
  midiFidelity: 0.8,
  shape: '9:16',
  videoFps: 60,
  renderSeconds: 60,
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

test('the output devices are kept by their names for each destination, and forgotten with none', () => {
  expect(recallOutputs()).toEqual({})
  rememberOutputs({ destination: 'Speakers', 'destination#2': 'Buds' })
  expect(recallOutputs()).toEqual({ destination: 'Speakers', 'destination#2': 'Buds' })
  rememberOutputs({})
  expect(recallOutputs()).toEqual({})
  localStorage.setItem('wada-wada:outputs', JSON.stringify({ destination: 3, other: 'Buds' }))
  expect(recallOutputs()).toEqual({ other: 'Buds' })
  localStorage.setItem('wada-wada:outputs', '{')
  expect(recallOutputs()).toEqual({})
})

test('the one device of an earlier visit is the first destination’s, until it is kept anew', () => {
  localStorage.setItem('wada-wada:output', JSON.stringify({ label: 'Speakers' }))
  expect(recallOutputs()).toEqual({ destination: 'Speakers' })
  rememberOutputs({ destination: 'Speakers' })
  expect(localStorage.getItem('wada-wada:output')).toBeNull()
  localStorage.setItem('wada-wada:output', JSON.stringify({ label: 3 }))
  localStorage.removeItem('wada-wada:outputs')
  expect(recallOutputs()).toEqual({})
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
  expect(() => rememberOutputs({ a: 'x' })).not.toThrow()
  expect(() => rememberOutputs({})).not.toThrow()
})

test('a shape that is not one of the three is not taken', () => {
  localStorage.setItem('wada-wada:view', JSON.stringify({ shape: '4:3' }))
  expect(recall(['night'])).toEqual({})
  localStorage.setItem('wada-wada:view', JSON.stringify({ shape: '3:2' }))
  expect(recall(['night'])).toEqual({ shape: '3:2' })
})

test('a frame rate of a video is 30 or 60, and nothing else', () => {
  localStorage.setItem('wada-wada:view', JSON.stringify({ videoFps: 24 }))
  expect(recall(['night'])).toEqual({})
  localStorage.setItem('wada-wada:view', JSON.stringify({ videoFps: 60 }))
  expect(recall(['night'])).toEqual({ videoFps: 60 })
})

test('a render length that the menu does not offer is not taken', () => {
  localStorage.setItem('wada-wada:view', JSON.stringify({ renderSeconds: 45 }))
  expect(recall(['night'])).toEqual({})
  localStorage.setItem('wada-wada:view', JSON.stringify({ renderSeconds: 120 }))
  expect(recall(['night'])).toEqual({ renderSeconds: 120 })
})
