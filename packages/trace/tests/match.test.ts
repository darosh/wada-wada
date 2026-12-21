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
      undo: [],
      declares: ['level'],
      after: [],
      reshaped: [],
      dropped: [],
    })
  })

  it('takes a param and a type line before the start call', () => {
    const next = before(BASE, 'osc.connect', "osc.type = 'square'\ngain.gain.value = 0.5")
    expect(plan(next)).toMatchObject({ ranks: [0, 1, 2, 6, 7, 3, 4, 5] })
  })

  it('takes comments and blank lines that come or go', () => {
    expect(plan(`// a tone\n\n${BASE}`)).toEqual({
      from: ranksOf(6),
      ranks: ranksOf(6),
      undo: [],
      declares: [],
      after: [],
      reshaped: [],
      dropped: [],
    })
  })

  it('refuses a statement that changed while others use what it declares', () => {
    expect(refusal(BASE.replace('gain: 0.2', 'gain: level()'))).toContain('changed or removed')
  })

  it('takes a cable that is gone: it is cut on what plays', () => {
    const next = BASE.replace('osc.connect(gain)\n', '')
    expect(plan(next)).toMatchObject({ undo: ['osc.disconnect(gain)'] })
  })

  it('cuts the cables of a chain, by output and input too, and into a param', () => {
    const b = `${BASE}const b = new GainNode(ctx)\n`
    const was = `${b}osc.connect(b, 0, 0).connect(ctx.destination)\nosc.connect(gain.gain)\n`
    expect(plan(b, was)).toMatchObject({
      undo: [
        'osc.disconnect(b, 0, 0)',
        'b.disconnect(ctx.destination)',
        'osc.disconnect(gain.gain)',
      ],
    })
  })

  it('stops and cuts off a node whose lines are all gone', () => {
    const next = BASE.replace('const osc = new OscillatorNode(ctx, { frequency: 220 })\n', '')
      .replace('osc.connect(gain)\n', '')
      .replace('osc.start()\n', '')
    expect(plan(next)).toMatchObject({
      undo: ['osc.disconnect(gain)', 'osc.stop?.()', 'osc.disconnect()'],
    })
  })

  it('takes a node with its param and type lines gone, made by a factory too', () => {
    const was = `${BASE}const lfo = ctx.createOscillator()\nlfo.type = 'square'\nlfo.frequency.value = 2\nlfo.start()\n`
    expect(plan(BASE, was)).toMatchObject({ undo: ['lfo.stop?.()', 'lfo.disconnect()'] })
  })

  it('sets back a param or type whose line is gone: to the constructor, or to the default', () => {
    const was = `${BASE}gain.gain.value = 0.5\nosc.detune.value = 7\n`
    expect(plan(BASE, was)).toMatchObject({
      undo: ['gain.gain.value = 0.2', 'osc.detune.value = osc.detune.defaultValue'],
    })
    const shaper = `${BASE}const s = new WaveShaperNode(ctx)\n`
    expect(plan(shaper, `${shaper}s.oversample = '4x'\n`)).toMatchObject({
      undo: ["__w.setBack(s, 'oversample')"],
    })
    expect(plan(BASE, `${BASE}osc.type = 'square'\n`)).toMatchObject({
      undo: ["__w.setBack(osc, 'type')"],
    })
    const b = `${BASE}const f = ctx.createBiquadFilter()\n`
    expect(plan(b, `${b}f.type = 'notch'\n`)).toMatchObject({ undo: ["__w.setBack(f, 'type')"] })
  })

  it('does not set back what it can not know', () => {
    const changed = 'changed or removed'
    // set by another line too
    expect(
      refusal(`${BASE}gain.gain.value = 1\n`, `${BASE}gain.gain.value = 1\ngain.gain.value = 2\n`),
    ).toContain(changed)
    // computed in the constructor
    const was = BASE.replace('gain: 0.2', 'gain: 1 / 5')
    expect(refusal(was, `${was}gain.gain.value = 0.5\n`)).toContain(changed)
    // a handler, a wave, and a node that is not declared by name
    expect(
      refusal(
        BASE,
        `${BASE}osc.onended = () => {}
`,
      ),
    ).toContain(changed)
    const wave = `${BASE}osc.setPeriodicWave(ctx.createPeriodicWave([0, 1], [0, 0]))
`
    expect(
      refusal(
        wave,
        `${wave}osc.type = 'square'
`,
      ),
    ).toContain(changed)
    expect(refusal(BASE, `${BASE}ctx.destination.channelCount.value = 1\n`)).toContain(changed)
  })

  it('cuts a cable once, when two lines that are gone made it', () => {
    const was = `${BASE}osc.connect(gain)\n`
    const next = BASE.replace('osc.connect(gain)\n', '')
    expect(plan(next, was)).toMatchObject({ undo: ['osc.disconnect(gain)'] })
  })

  it('refuses what it can not take back', () => {
    // a start of a node that stays
    expect(refusal(BASE.replace('osc.start()\n', ''))).toContain('changed or removed')
    // a node that something still names, also in a function
    const timed = `${BASE}setInterval(() => osc.detune.value, 100)\n`
    const gone = timed
      .replace('const osc = new OscillatorNode(ctx, { frequency: 220 })\n', '')
      .replace('osc.connect(gain)\n', '')
      .replace('osc.start()\n', '')
    expect(refusal(gone, timed)).toContain('osc')
    // the same cable is made again by a line that stays
    const twice = `${BASE}osc.connect(gain).connect(ctx.destination)\n`
    expect(refusal(twice.replace('osc.connect(gain)\nga', 'ga'), twice)).toContain(
      'changed or removed',
    )
  })

  it('takes out a node of a class of the document, and the class with it', () => {
    const own = `${BASE}class Voice extends GainNode {}\nconst v = new Voice(ctx)\n`
    const undo = ['__w.unmake(v)']
    expect(plan(`${BASE}class Voice extends GainNode {}\n`, own)).toMatchObject({ undo })
    expect(plan(BASE, own)).toMatchObject({ undo })
  })

  it('sets back a param of a node of a class to what its constructor left', () => {
    const own = `${BASE}class Voice extends GainNode {}\nconst v = new Voice(ctx)\n`
    expect(plan(own, `${own}v.gain.value = 0.5\n`)).toMatchObject({
      undo: ["__w.setBack(v, 'gain')"],
    })
    // also one whose class is named as those of the browser are
    const pad = `${BASE}class PadNode extends GainNode {}\nconst p = new PadNode(ctx)\n`
    expect(plan(pad, `${pad}p.gain.value = 0.5\n`)).toMatchObject({
      undo: ["__w.setBack(p, 'gain')"],
    })
    // not what is not a node: nothing would keep its value
    const bag = `${BASE}class Bag {}\nconst b = new Bag()\n`
    expect(refusal(bag, `${bag}b.level.value = 0.5\n`)).toContain('changed or removed')
  })

  it('adds and takes out a clip, with the import of the runtime', () => {
    const imported = `import { play } from '@wada-wada/runtime'\n`
    const made = `${imported}${BASE}const sequence = play('~', null, { ctx })\n`
    expect(plan(made, BASE)).toMatchObject({ undo: [], declares: ['play', 'sequence'] })
    expect(plan(BASE, made)).toMatchObject({
      undo: ['__w.unclip(sequence, "sequence")'],
      after: [],
    })
    // made anew under its name, as when its line changes
    expect(plan(made.replace("'~'", "'x'"), made)).toMatchObject({
      after: ['__w.restop("sequence", sequence)'],
    })
    const other = made.replace("play('~', null, { ctx })", 'new GainNode(ctx)')
    expect(plan(other, made)).toMatchObject({ after: [] })
    // taken out before another line: undo puts it back there
    const after = `${made}const other = new GainNode(ctx)\n`
    expect(plan(after, `${imported}${BASE}const other = new GainNode(ctx)\n`)).toHaveProperty(
      'ranks',
    )
    // an import goes only when nothing needs it, and others are not for a playing text
    expect(refusal(made.replace(imported, ''), made)).toContain("'play' is still used")
    expect(refusal(`import x from './x'\n${BASE}`, BASE)).toContain('import or export')
  })

  it('takes out an instrument that is let go, when nothing plays it', () => {
    const made = `${BASE}const beep = (time) => time\n`
    expect(planExtension(made, [], BASE, ['beep'])).toMatchObject({
      undo: ['__w.uninstrument("beep")'],
      dropped: ['beep'],
    })
    const played = `${made}beep(0)\n`
    expect(planExtension(played, [], `${BASE}beep(0)\n`, ['beep'])).toHaveProperty('reason')
    // a function that is no instrument stays
    expect(planExtension(made, [], BASE)).toHaveProperty('reason')
  })

  it('gives a node the options that its declaration has now', () => {
    const was = `${BASE}const s = new WaveShaperNode(ctx)\n`
    expect(
      plan(`${BASE}const s = new WaveShaperNode(ctx, { oversample: '2x' })\n`, was),
    ).toMatchObject({ undo: [`__w.assign(s, "oversample", '2x')`], declares: [] })
    const two = `${BASE}const d = new DelayNode(ctx, { delayTime: 0.1 })\n`
    expect(plan(`${BASE}const d = new DelayNode(ctx)\n`, two)).toMatchObject({
      undo: ['__w.unassign(d, "delayTime")'],
    })
    // a call, a property that is gone, and a value that a line sets afterwards: not taken as the
    // same node, which others use
    const used = (line: string, use: string) => `${BASE}${line}\n${use}\n`
    const delay = 'const d = new DelayNode(ctx, { delayTime: 0.1 })'
    for (const [now, was, use] of [
      ['const d = new DelayNode(ctx, { delayTime: Math.random() })', delay, 'gain.connect(d)'],
      [
        'const s = new ConvolverNode(ctx)',
        'const s = new ConvolverNode(ctx, { channelCount: 1 })',
        'gain.connect(s)',
      ],
      ['const d = new DelayNode(ctx)', delay, 'd.delayTime.value = 0.3'],
    ] as const)
      expect(refusal(used(now, use), used(was, use))).toContain('still used')
  })

  it('gives the default of a property whose option is taken out', () => {
    const was = `${BASE}const s = new WaveShaperNode(ctx, { oversample: '2x' })\ngain.connect(s)\n`
    expect(plan(`${BASE}const s = new WaveShaperNode(ctx)\ngain.connect(s)\n`, was)).toMatchObject({
      undo: [`__w.assign(s, "oversample", 'none')`],
    })
  })

  it('does not take apart a class that goes on by itself, or uses the document', () => {
    for (const body of [
      'constructor(c) { super(c); setInterval(() => {}, 100) }',
      'constructor(c) { super(c); this.onended = () => {} }',
      'constructor(c) { super(c); gain.connect(this) }',
    ]) {
      const own = `${BASE}class Voice extends GainNode { ${body} }\nconst v = new Voice(ctx)\n`
      expect(refusal(BASE, own)).toContain('changed or removed')
    }
    // a class that something still uses stays needed
    const two = `${BASE}class Voice extends GainNode {}\nconst v = new Voice(ctx)\n`
    expect(refusal(`${BASE}const v = new Voice(ctx)\n`, two)).toContain('still used')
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
