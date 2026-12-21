// A node added to a running example does not run it again, also when it was warmed up first, as the app does.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import formant from '../../../../examples/formant.js?raw'
import { fromClick } from '../../../../packages/sandbox/tests/browser/click.ts'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'

let session: Session | undefined
afterEach(() => session?.stop())

test('an oscillator added to the formant example while it plays is no new run, after a warm-up too', async () => {
  session = new Session()
  const w = new Workspace(session, formant)
  // the app finds the graph before the run
  await session.warmup(formant)
  await fromClick(() => void session!.run(formant, false, true))
  await vi.waitFor(() => expect(session!.ready).toBe(true), 15_000)
  const runs = session.restarts
  const id = w.addNode('OscillatorNode', 'user')
  expect(id).toBeTruthy()
  await vi.waitFor(() => expect(session!.graph.nodes.some((n) => n.id === id)).toBe(true), 10_000)
  await vi.waitFor(() => expect(session!.ready).toBe(true), 10_000)
  expect(session.restarts).toBe(runs)
  expect(session.source).toBe(w.code)
  // the example goes on: its own nodes are still there, and nothing was reported as wrong
  expect(session.graph.nodes.some((n) => n.id === 'osc')).toBe(true)
  expect(session.errors).toEqual([])
  // the app then places the node in a cell, which is the metadata block: that does not run it again
  expect(w.apply({ type: 'place', cells: { [id!]: [3, 3] } }, 'user')).toBe(true)
  await vi.waitFor(() => expect(session!.source).toBe(w.code), 5_000)
  await vi.waitFor(() => expect(session!.ready).toBe(true), 10_000)
  expect(session.restarts).toBe(runs)
}, 60_000)

const block = `/* @wada
{ "version": 2, "cells": { "osc": [0, 0], "gain": [2, 0], "destination": [4, 0] } }
*/
`

test('a node added and wired in is no new run when blank lines and the layout block follow the code', async () => {
  const { act } = await import('../../src/agent/act.ts')
  const code = `const ctx = new AudioContext()
const osc = new OscillatorNode(ctx, { frequency: 220 })
const gain = new GainNode(ctx, { gain: 0.2 })
osc.connect(gain)
gain.connect(ctx.destination)
osc.start()

${block}`
  session = new Session()
  const w = new Workspace(session, code)
  await session.warmup(code)
  await fromClick(() => void session!.run(code, false, true))
  await vi.waitFor(() => expect(session!.ready).toBe(true), 15_000)
  const runs = session.restarts
  const result = await act(w, {
    steps: [
      { action: 'add', nodeType: 'DelayNode' },
      { action: 'connect', from: 'osc', to: 'delay' },
      { action: 'connect', from: 'delay', to: 'gain' },
    ],
  })
  expect(result).toMatchObject({ ok: true, steps: [{ ok: true }, { ok: true }, { ok: true }] })
  expect(session.restartReason).toBe('')
  expect(session.restarts).toBe(runs)
  expect(session.graph.edges.some((e) => e.id === 'delay>gain')).toBe(true)
}, 60_000)
