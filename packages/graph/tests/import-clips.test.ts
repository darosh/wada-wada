import { expect, test } from 'vite-plus/test'
import {
  applyChanges,
  editChanges,
  emptyGraph,
  eventsOf,
  isMetaEdit,
  withEvents,
  type Edit,
} from '../src/index.ts'

const base = `import { Clock, play } from "@wada-wada/runtime";
const ctx = new AudioContext();
`

const graphOf = (document: string) => withEvents(emptyGraph(), document)
const importing = (clips: { name: string; pattern: string | string[] }[], cps = 0.5): Edit => ({
  type: 'importClips',
  cps,
  clips,
})
const run = (document: string, edit: Edit) =>
  applyChanges(document, editChanges(document, graphOf(document), edit))
const refused = (document: string, edit: Edit) => {
  try {
    editChanges(document, graphOf(document), edit)
  } catch (error) {
    return (error as Error).message
  }
}

const two = importing([
  { name: 'Lead', pattern: '[c4 e4]/2' },
  { name: 'Bass', pattern: '[c2]' },
])

test('writes a clock, a gain, one instrument and a clip for each, all connected', () => {
  const next = run(base, two)
  expect(next).toContain('const midiClock = new Clock(ctx, { cps: 0.5 });')
  expect(next).toContain(
    'const lead = play("[c4 e4]/2", playVoice, { clock: midiClock, name: "Lead" });',
  )
  expect(next.match(/@instrument/g)).toHaveLength(1)
  // the instrument sounds through a gain that is turned down, and not straight to the output
  expect(next).toContain(
    'const voiceGain = new GainNode(ctx, { gain: 0.5 });\nvoiceGain.connect(ctx.destination);',
  )
  expect(next).toContain('.connect(voiceGain);')
  expect(next).not.toContain('.connect(ctx.destination);\n  osc.start')
  const { nodes, edges } = eventsOf(next)
  expect(nodes.filter((n) => n.type === 'Clip').map((n) => n.id)).toEqual([
    'clip:lead',
    'clip:bass',
  ])
  expect(edges.map((e) => e.id)).toEqual([
    'clip:lead>instrument:playVoice',
    'clip:bass>instrument:playVoice',
  ])
  expect(nodes.find((n) => n.id === 'clip:lead')!.event).toMatchObject({ name: 'Lead' })
})

test('blocks are apart: clock, instrument and every clip have a blank line between', () => {
  const next = run(base, two)
  expect(next).toContain(';\n\nconst midiClock = new Clock')
  expect(next).toContain(';\n\n/**\n * @instrument')
  expect(next).toContain('};\n\nconst lead = play(')
  expect(next).toContain(');\n\nconst bass = play(')
})

test('voices that play at once are an array, one on each line, and a lone voice is a string', () => {
  const next = run(
    base,
    importing([
      { name: 'Lead', pattern: ['[c4 e4]/2', '[g2]/2'] },
      { name: 'Bass', pattern: ['[c2]/2'] },
    ]),
  )
  expect(next).toContain(`const lead = play(
  [
    "[c4 e4]/2",
    "[g2]/2",
  ],
  playVoice,
  { clock: midiClock, name: "Lead" },
);

const bass = play("[c2]/2", playVoice,`)
  const clips = eventsOf(next).nodes.filter((n) => n.type === 'Clip')
  expect(clips.map((n) => n.event)).toMatchObject([
    { name: 'Lead', pattern: '[c4 e4]/2, [g2]/2' },
    { name: 'Bass', pattern: '[c2]/2' },
  ])
  expect(eventsOf(next).edges).toHaveLength(2)
})

test('a clip with no voices is refused', () => {
  expect(refused(base, importing([{ name: 'Lead', pattern: [] }]))).toContain('no voices')
})

test('it is an edit of the code, not of the metadata block', () => {
  expect(isMetaEdit(two)).toBe(false)
})

test('a clock of the user is not touched, and gets a new one beside it', () => {
  const own = `${base}const midiClock = new Clock(ctx, { cps: 2 });\n`
  const next = run(own, two)
  expect(next).toContain('const midiClock = new Clock(ctx, { cps: 2 });')
  expect(next).toContain('const midiClock2 = new Clock(ctx, { cps: 0.5 });')
  expect(next).toContain('clock: midiClock2')
})

test('the import is added when it is not there, with what is missing', () => {
  const bare = 'const ctx = new AudioContext();\n'
  expect(run(bare, two).startsWith('import { Clock, play } from "@wada-wada/runtime";\n')).toBe(
    true,
  )
  const onlyPlay = 'import { play } from "@wada-wada/runtime";\nconst ctx = new AudioContext();\n'
  const next = run(onlyPlay, two)
  expect(next).toContain('import { Clock } from "@wada-wada/runtime";')
  expect(next.match(/import \{ play \}/g)).toHaveLength(1)
})

test('a namespace import is used as it is', () => {
  const ns = 'import * as rt from "@wada-wada/runtime";\nconst ctx = new AudioContext();\n'
  const next = run(ns, two)
  expect(next).toContain('new rt.Clock(ctx, { cps: 0.5 })')
  expect(next).toContain('= rt.play("[c4 e4]/2"')
})

test('names are data: quotes, newlines and comment marks stay in the string', () => {
  const name = 'a"\n*/${x}'
  const next = run(base, importing([{ name, pattern: '[c4]' }]))
  const clips = eventsOf(next).nodes.filter((n) => n.type === 'Clip')
  expect(clips).toHaveLength(1)
  expect(clips[0]!.event).toMatchObject({ name })
})

test('variable names are valid, different and not keywords', () => {
  const next = run(
    base,
    importing(
      ['Lead', 'Lead', 'class', '1st', '', 'ça va', 'Bass ch 2'].map((name) => ({
        name,
        pattern: '[c4]',
      })),
    ),
  )
  const names = [...next.matchAll(/^const (\w+) = play\(/gm)].map((m) => m[1])
  expect(names).toEqual(['lead', 'lead2', 'class_', '_1st', 'clip', 'ca_va', 'bass_ch_2'])
  expect(eventsOf(next).nodes.filter((n) => n.type === 'Clip')).toHaveLength(7)
})

test('64 clips in one edit', () => {
  const clips = Array.from({ length: 64 }, (_, i) => ({ name: `Track ${i}`, pattern: '[c4]' }))
  const next = run(base, importing(clips))
  expect(eventsOf(next).nodes.filter((n) => n.type === 'Clip')).toHaveLength(64)
})

test('it is refused, with the reason and nothing written, when it cannot be done', () => {
  expect(refused('const a = 1;', two)).toContain('AudioContext')
  expect(refused('const play = 1;\nconst ctx = new AudioContext();', two)).toContain(
    '`play` is already used',
  )
  expect(refused('const Clock = 1;\nconst ctx = new AudioContext();', two)).toContain(
    '`Clock` is already used',
  )
  expect(refused(base, importing([]))).toContain('no clips')
  expect(refused(base, importing(two.type === 'importClips' ? two.clips : [], 0))).toContain(
    'tempo',
  )
  expect(
    refused(base, importing(two.type === 'importClips' ? two.clips : [], Number.NaN)),
  ).toContain('tempo')
})
