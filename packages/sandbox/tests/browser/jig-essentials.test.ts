// The example with every plugin of Jig Essentials (examples/test/jig-essentials.js): all 43 are loaded from
// strandz.it under the CSP, wired with sound and with MIDI, and the track makes sound.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import example from '../../../../examples/test/jig-essentials.js?raw'
import { createSandbox, parsePolicy, unknownRequests } from '../../src/index.ts'
import { fromClick } from './click.ts'

const once = parsePolicy('https://strandz.it/jig-essentials/\n').lines

/** The plugins of the collection: the folders of its `plugins`. */
const ALL = [
  'jigarp',
  'jigbass',
  'jigbassgen',
  'jigbeatgen',
  'jigchop',
  'jigchordgen',
  'jigcomp',
  'jigdelay',
  'jigdenoise',
  'jigdistort',
  'jigdrum',
  'jigduck',
  'jigeq',
  'jigfilter',
  'jiggate',
  'jigglue',
  'jiggm',
  'jigharmony',
  'jigir',
  'jigkeys',
  'jiglimit',
  'jigloop',
  'jigmelgen',
  'jigmeter',
  'jigmod',
  'jigperc',
  'jigpitch',
  'jigpmix',
  'jigsampler',
  'jigskream',
  'jigspect',
  'jigstereo',
  'jigstring',
  'jigsynth',
  'jigtapestop',
  'jigtilt',
  'jigtrans',
  'jigtune',
  'jigtuner',
  'jigutil',
  'jigverb',
  'jigvoc',
  'jigwind',
]

test('the urls are made in the code, so the host is not asked for before the run: the frame refuses it and the app asks then', () => {
  expect(unknownRequests(example)).toEqual([])
})

let sandbox: ReturnType<typeof createSandbox> | undefined
afterEach(() => sandbox?.dispose())

test('in the sandbox all 43 are modules, the MIDI between them is cables of notes, and the track sounds', async () => {
  sandbox = createSandbox(example, { once, runTimeout: 60000 })
  const state = await fromClick(() => sandbox!.run())
  expect(state.errors).toEqual([])
  await vi.waitFor(
    async () => {
      const now = await sandbox!.live()
      expect(now.contexts[0]?.state).toBe('running')
      expect(now.levels[0]).toBeGreaterThan(0.001)
    },
    { timeout: 60000 },
  )
  const { graph, errors } = await sandbox.snapshot()
  expect(errors).toEqual([])
  const modules = graph.nodes.filter((n) => n.wam)
  expect(modules).toHaveLength(ALL.length)
  // the generators of MIDI send it, the instruments take it
  const sends = modules.filter((n) => n.midi?.out).map((n) => n.id)
  expect(sends).toEqual(
    expect.arrayContaining(['chordgen', 'bassgen', 'melgen', 'beatgen', 'arp', 'tune']),
  )
  const notes = graph.edges.filter((e) => e.id.endsWith('@midi')).map((e) => e.id)
  expect(notes.toSorted()).toEqual(
    [
      'chordgen>keys',
      'chordgen>gm',
      'chordgen>arp',
      'chordgen>bassgen',
      'chordgen>melgen',
      'arp>string',
      'bassgen>synth',
      'bassgen>sampler',
      'beatgen>drum',
      'melgen>wind',
      'tune>perc',
    ]
      .map((id) => `${id}@midi`)
      .toSorted(),
  )
  // the kick of the kit is the key of the ducker: output 2 to its second input
  expect(
    graph.edges.some(
      (e) => e.from === 'drum' && e.to === 'duck' && e.output === 1 && e.input === 1,
    ),
  ).toBe(true)
  // and it does not clip
  expect((await sandbox.live()).levels[0]).toBeLessThan(1)
  // MIDI of a generator is told to the app
  await vi.waitFor(async () => expect((await sandbox!.live()).midi.length).toBeGreaterThan(0), {
    timeout: 30000,
  })
}, 120000)
