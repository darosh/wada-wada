import { parse } from '@wada-wada/scenario'
import { expect, test } from 'vite-plus/test'
import { planOf } from '../../src/render/plan.ts'

const scenario = (text: string) => {
  const found = parse(text)
  if (!found.ok) throw new Error(JSON.stringify(found.errors))
  return found.scenario
}

test('no scenario is the default length, run wait stop', () => {
  const plan = planOf(undefined, 30)
  expect(plan.seconds).toBe(30)
  expect(plan.refused).toEqual([])
  expect(plan.scenario.commands.map((c) => c.kind)).toEqual(['step', 'wait', 'step'])
})

test('run, waits and stop are the length of the waits between them', () => {
  const plan = planOf(scenario('run\nwait 4000\nwait 2000\nstop\nwait 9000'), 30)
  expect(plan.seconds).toBe(6)
})

test('a scenario with no run, or with no waits after it, is the default', () => {
  expect(planOf(scenario('camera 0 0 0 10 0.5 0'), 30).seconds).toBe(30)
  expect(planOf(scenario('run\nstop'), 12).seconds).toBe(12)
})

test('camera, select, flow and theme steps after run are allowed', () => {
  const plan = planOf(
    scenario(
      'run\ncamera 0 0 0 9 0.4 0 over 2000\nselect a\nshow flow\ntheme dark\nwait 3000\nstop',
    ),
    30,
  )
  expect(plan.refused).toEqual([])
  expect(plan.seconds).toBe(3)
})

test('an add after run is refused with its line, and one before it is not', () => {
  const plan = planOf(
    scenario('add OscillatorNode as o\nrun\nwait 1000\nadd GainNode as g\nstop'),
    30,
  )
  expect(plan.refused).toHaveLength(1)
  expect(plan.refused[0]!.line).toBe(4)
  expect(plan.refused[0]!.message).toMatch(/not rendered/)
})

test('record and screenshot and load example after run are refused', () => {
  const plan = planOf(
    scenario('run\nrecord video\nscreenshot\nload example a\nwait 1000\nstop'),
    30,
  )
  expect(plan.refused.map((r) => r.line)).toEqual([2, 3, 4])
})

test('speed does not change the length', () => {
  expect(planOf(scenario('speed 4\nrun\nwait 8000\nstop'), 30).seconds).toBe(8)
})
