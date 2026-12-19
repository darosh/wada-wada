// Finding repeats in a row of tokens, in the grammar that undertone's mini-notation reads:
//   `x!m`          m steps of weight 1
//   `x*m@W`        x sped up m times in a step of weight W
//   `[a b]*m@W`    a block of any size, repeated
// The exact search is an interval DP over all splits and all repeats, O(n³) for n tokens.

/** One step of a sequence. */
export interface Token {
  /** The text of the step without its weight. */
  core: string
  /** The weight of the step: its share of the time of the sequence. */
  w: number
  /** A word or a `[group]`, so that `*m` may follow it as it is. */
  plain: boolean
  /** Carries its own weight already, such as `c4!3`. */
  bare: boolean
}

/** A written sequence of steps. */
export interface Seq {
  str: string
  /** The sum of the weights of its steps. */
  w: number
  /**
   * The one token that the sequence is. A bare `x!m` is such a token too, though it is m steps:
   * `bare` says that it has its weight already and no `@` may follow.
   */
  single: Token | null
}

export const leaf = (core: string, w: number): Token => ({ core, w, plain: true, bare: false })

export const emit = (t: Token) => (t.bare || t.w === 1 ? t.core : `${t.core}@${t.w}`)

const digits = (n: number) => String(n).length

export function plainSeq(tokens: Token[]): Seq {
  return {
    str: tokens.map(emit).join(' '),
    w: tokens.reduce((sum, t) => sum + t.w, 0),
    single: tokens.length === 1 ? tokens[0]! : null,
  }
}

/** What the DP needs to know of a written sequence, without building its text. */
interface Info {
  len: number
  w: number
  /** Length of the core when it is one step, else -1. */
  sCore: number
  sPlain: boolean
}

const infoOf = (t: Token): Info => ({
  len: emit(t).length,
  w: t.w,
  sCore: t.core.length,
  sPlain: t.plain && !t.bare,
})

/** The size of `x` repeated `m` times. Same lengths as `repeat`. */
function repeatInfo(x: Info, m: number): Info {
  if (x.sCore >= 0) {
    if (x.w === 1 && x.sPlain)
      return { len: x.sCore + 1 + digits(m), w: m, sCore: -1, sPlain: false }
    const core = x.sPlain ? x.sCore + 1 + digits(m) : x.sCore + 3 + digits(m)
    const W = m * x.w
    return { len: core + (W !== 1 ? 1 + digits(W) : 0), w: W, sCore: core, sPlain: false }
  }
  const core = 2 + x.len + 1 + digits(m)
  const W = m * x.w
  return { len: core + 1 + digits(W), w: W, sCore: core, sPlain: false }
}

/** `x` repeated `m` times. */
function repeat(x: Seq, m: number): Seq {
  if (x.single) {
    const t = x.single
    if (t.w === 1 && t.plain && !t.bare) {
      const bare: Token = { core: `${t.core}!${m}`, w: m, plain: false, bare: true }
      return { str: bare.core, w: m, single: bare }
    }
    const core = t.plain && !t.bare ? `${t.core}*${m}` : `[${t.core}]*${m}`
    const tok: Token = { core, w: m * t.w, plain: false, bare: false }
    return { str: emit(tok), w: tok.w, single: tok }
  }
  const tok: Token = { core: `[${x.str}]*${m}`, w: m * x.w, plain: false, bare: false }
  return { str: emit(tok), w: tok.w, single: tok }
}

function idsOf(tokens: Token[]) {
  const seen = new Map<string, number>()
  return Int32Array.from(tokens, (t) => {
    const key = `${t.core}|${t.w}|${t.bare ? 1 : 0}`
    if (!seen.has(key)) seen.set(key, seen.size)
    return seen.get(key)!
  })
}

/** ext[p][i]: how many consecutive q ≥ i have ids[q] equal to ids[q + p]. */
function extensions(ids: Int32Array) {
  const n = ids.length
  const ext: Int32Array[] = [new Int32Array(0)]
  for (let p = 1; p < n; p++) {
    const e = new Int32Array(n + 1)
    for (let i = n - p - 1; i >= 0; i--) e[i] = ids[i] === ids[i + p] ? e[i + 1]! + 1 : 0
    ext[p] = e
  }
  return ext
}

const LEAF = 0
const CAT = 1
const REP = 2

/** The shortest writing of the tokens, for repeats that may nest and blocks of any size. */
export function dpCompress(tokens: Token[]): Seq {
  const n = tokens.length
  if (n === 0) return { str: '', w: 0, single: null }
  const ext = extensions(idsOf(tokens))
  const S = n + 1
  const len = new Int32Array(S * S).fill(0x3fffffff)
  const W = new Int32Array(S * S)
  const sCore = new Int32Array(S * S).fill(-1)
  const sPlain = new Uint8Array(S * S)
  const kind = new Int8Array(S * S)
  const arg = new Int32Array(S * S)
  const infoAt = (c: number): Info => ({
    len: len[c]!,
    w: W[c]!,
    sCore: sCore[c]!,
    sPlain: !!sPlain[c],
  })
  for (let i = 0; i < n; i++) {
    const c = i * S + i + 1
    const f = infoOf(tokens[i]!)
    len[c] = f.len
    W[c] = f.w
    sCore[c] = f.sCore
    sPlain[c] = f.sPlain ? 1 : 0
  }
  for (let L = 2; L <= n; L++) {
    for (let i = 0; i + L <= n; i++) {
      const j = i + L
      const c = i * S + j
      let best = 0x3fffffff
      // repeats first, so that they win a tie
      for (let p = 1; p * 2 <= L; p++) {
        if (L % p || ext[p]![i]! < L - p) continue
        const r = repeatInfo(infoAt(i * S + i + p), L / p)
        if (r.len < best) {
          best = r.len
          len[c] = r.len
          W[c] = r.w
          sCore[c] = r.sCore
          sPlain[c] = 0
          kind[c] = REP
          arg[c] = p
        }
      }
      for (let k = i + 1; k < j; k++) {
        const l = len[i * S + k]! + 1 + len[k * S + j]!
        if (l < best) {
          best = l
          len[c] = l
          W[c] = W[i * S + k]! + W[k * S + j]!
          sCore[c] = -1
          sPlain[c] = 0
          kind[c] = CAT
          arg[c] = k
        }
      }
    }
  }
  const build = (i: number, j: number): Seq => {
    const c = i * S + j
    if (kind[c] === LEAF) return plainSeq([tokens[i]!])
    if (kind[c] === CAT) {
      const a = build(i, arg[c]!)
      const b = build(arg[c]!, j)
      return { str: `${a.str} ${b.str}`, w: a.w + b.w, single: null }
    }
    return repeat(build(i, i + arg[c]!), (j - i) / arg[c]!)
  }
  return build(0, n)
}

/** Takes the repeat that saves the most, writes it, and looks again. Fast, and not optimal. */
export function greedyCompress(tokens: Token[]): Seq {
  let t = tokens.slice()
  for (;;) {
    const n = t.length
    if (n < 2) break
    const ids = idsOf(t)
    const ext = extensions(ids)
    const lens = t.map((x) => emit(x).length)
    let best: { i: number; p: number; m: number; saving: number; seq: Seq } | undefined
    for (let p = 1; p * 2 <= n; p++) {
      for (let i = 0; i + 2 * p <= n; i++) {
        const m = Math.floor((ext[p]![i]! + p) / p)
        if (m < 2) continue
        // a run that starts at i - p was found there
        if (i >= p && ids[i - p] === ids[i]) continue
        let original = m * p - 1
        for (let q = i; q < i + m * p; q++) original += lens[q]!
        const seq = repeat(plainSeq(t.slice(i, i + p)), m)
        const saving = original - seq.str.length
        if (saving > 0 && (!best || saving > best.saving)) best = { i, p, m, saving, seq }
      }
    }
    if (!best) break
    t = [...t.slice(0, best.i), best.seq.single!, ...t.slice(best.i + best.m * best.p)]
  }
  return plainSeq(t)
}
