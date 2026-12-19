// Bars as mini-notation: `[layer1,layer2]/N`, one cycle to a bar. A bar is a step of weight 1,
// written `[c4 e4@2 ~]`, and equal bars and equal blocks of bars are found as repeats.
import { dpCompress, greedyCompress, leaf, plainSeq, type Seq, type Token } from './compress.ts'
import { barKey, type Bar, type Event } from './quantize.ts'

export type Search = 'exact' | 'greedy' | 'none'

const searches: Record<Search, (tokens: Token[]) => Seq> = {
  exact: dpCompress,
  greedy: greedyCompress,
  none: plainSeq,
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/** Layers of one bar: an event goes to the first layer that is free by its onset. */
function layersOf(bar: Bar): Event[][] {
  const layers: Event[][] = []
  const ends: number[] = []
  for (const e of bar) {
    let l = ends.findIndex((end) => end <= e.on)
    if (l < 0) {
      l = ends.length
      layers.push([])
      ends.push(0)
    }
    layers[l]!.push(e)
    ends[l] = e.on + e.dur
  }
  return layers
}

const cache = new Map<string, Token>()
const CACHE_LIMIT = 50_000

/** One bar of one layer, as a step of weight 1. */
function barToken(events: Event[], g: number, search: Search): Token {
  const key = `${g}|${search}|${barKey(events)}`
  const hit = cache.get(key)
  if (hit) return hit
  const tokens: Token[] = []
  let at = 0
  for (const e of events) {
    if (e.on > at) tokens.push(leaf('~', e.on - at))
    tokens.push(leaf(e.ps.length > 1 ? `[${e.ps.join(',')}]` : e.ps[0]!, e.dur))
    at = e.on + e.dur
  }
  if (at < g) tokens.push(leaf('~', g - at))
  // weights are relative inside a bar
  let unit = 0
  for (const t of tokens) unit = gcd(unit, t.w)
  const reduced = tokens.map((t) => leaf(t.core, t.w / unit))
  const inner = searches[search](reduced)
  // `x!4` is four steps: as one bar it needs a group
  const single = inner.single && !inner.single.bare ? inner.single : undefined
  const token: Token = single
    ? { core: single.core, w: 1, plain: single.plain, bare: false }
    : { core: `[${inner.str}]`, w: 1, plain: true, bare: false }
  if (cache.size >= CACHE_LIMIT) cache.clear()
  cache.set(key, token)
  return token
}

/**
 * The bars of a clip as voices that play at once: one string for each layer, every one over
 * all the bars (`[...]/N`). `inner` finds repeats inside a bar, `top` repeats of bars and of
 * blocks of bars.
 */
export function barsToLayers(
  bars: Bar[],
  g: number,
  { inner = 'exact', top = 'exact' }: { inner?: Search; top?: Search } = {},
): string[] {
  if (bars.length === 0) return ['~']
  const perBar = bars.map(layersOf)
  const count = Math.max(1, ...perBar.map((layers) => layers.length))
  return Array.from({ length: count }, (_, l) => {
    const tokens = bars.map((_, b) => barToken(perBar[b]![l] ?? [], g, inner))
    return `[${searches[top](tokens).str}]${bars.length > 1 ? `/${bars.length}` : ''}`
  })
}

/** The same as one string, which is what the runtime makes of an array of voices. */
export const barsToMini = (bars: Bar[], g: number, search?: { inner?: Search; top?: Search }) =>
  barsToLayers(bars, g, search).join(', ')

/** The notes of bars, onsets in ticks, to score a result against what was played. */
export function barsToNotes(bars: Bar[], g: number, ticksPerBar: number) {
  return bars.flatMap((bar, b) =>
    bar.flatMap((e) =>
      e.ps.map((p) => ({ on: b * ticksPerBar + Math.round((e.on * ticksPerBar) / g), p })),
    ),
  )
}
