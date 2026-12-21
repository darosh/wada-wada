// Which edits of a playing document only add statements, and can be run beside what plays.
import { describe, expect, it } from 'vite-plus/test'
import { planExtension } from '../src/match.ts'

const BASE = `const ctx = new AudioContext()
const osc = new OscillatorNode(ctx, { frequency: 220 })
const gain = new GainNode(ctx, { gain: 0.2 })
osc.connect(gain)
gain.connect(ctx.destination)
osc.start()
`

/** The text with a line put in front of another. */
const before = (text: string, line: string, added: string) =>
  text.replace(line, `${added}\n${line}`)

const ranksOf = (n: number) => Array.from({ length: n }, (_, i) => i)
const plan = (next: string, was = BASE, ranks = ranksOf(was.trim().split('\n').length)) =>
  planExtension(was, ranks, next)
const refusal = (next: string, was = BASE) => (plan(next, was) as { reason: string }).reason

describe('planExtension', () => {
  it('takes a statement added in the middle: it runs after what was there', () => {
    const next = before(BASE, 'gain.connect', 'const level = new GainNode(ctx)')
    expect(plan(next)).toEqual({
      from: [0, 1, 2, 3, undefined, 4, 5],
      ranks: [0, 1, 2, 3, 6, 4, 5],
    })
  })

  it('takes a param and a type line before the start call', () => {
    const next = before(BASE, 'osc.connect', "osc.type = 'square'\ngain.gain.value = 0.5")
    expect(plan(next)).toMatchObject({ ranks: [0, 1, 2, 6, 7, 3, 4, 5] })
  })

  it('takes comments and blank lines that come or go', () => {
    expect(plan(`// a tone\n\n${BASE}`)).toEqual({ from: ranksOf(6), ranks: ranksOf(6) })
  })

  it('refuses a statement that changed or is gone', () => {
    expect(refusal(BASE.replace('osc.connect(gain)\n', ''))).toContain('changed or removed')
    expect(refusal(BASE.replace('gain: 0.2', 'gain: 0.3'))).toContain('changed or removed')
  })

  it('refuses a name used above the line that declares it', () => {
    const next =
      before(BASE, 'const gain', 'osc.connect(late)') + 'const late = new GainNode(ctx)\n'
    expect(refusal(next)).toContain("'late'")
  })

  it('refuses a write that would run after one that the text has below it', () => {
    const was = `${BASE}gain.gain.value = 0.3\n`
    const next = before(was, 'gain.gain.value = 0.3', 'gain.gain.value = 0.9')
    expect(refusal(next, was)).toContain('gain.gain')
    // below it is as it runs
    expect(plan(`${was}gain.gain.value = 0.9\n`, was)).toMatchObject({ from: expect.any(Array) })
  })

  it('refuses a write above a statement that reads it', () => {
    const was = `${BASE}const copy = new GainNode(ctx, { gain: gain.gain.value })\n`
    const next = before(was, 'const copy', 'gain.gain.value = 0.9')
    expect(refusal(next, was)).toContain('gain.gain')
  })

  it('keeps the order in which earlier additions ran', () => {
    const was = before(BASE, 'osc.connect', 'gain.gain.value = 0.5')
    // that line ran last
    const ranks = [0, 1, 2, 6, 3, 4, 5]
    const next = before(was, 'osc.start', 'gain.gain.setValueAtTime(1, 0)')
    expect(plan(next, was, ranks)).toMatchObject({ ranks: [0, 1, 2, 6, 3, 4, 7, 5] })
  })

  it('takes a call of another kind only at the end', () => {
    expect(refusal(before(BASE, 'osc.connect', 'setInterval(() => {}, 100)'))).toContain(
      'only at the end',
    )
    expect(plan(`${BASE}setInterval(() => {}, 100)\n`)).toMatchObject({ from: expect.any(Array) })
  })

  it('refuses an import, and a text that does not parse', () => {
    expect(refusal(`import 'x'\n${BASE}`)).toContain('import')
    expect(refusal(`${BASE}const (`)).toContain('parse')
  })
})
