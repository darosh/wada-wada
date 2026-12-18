// Bars that are nearly the same become one: they are grouped with a tolerance of a slot or so,
// and the group plays the notes that at least half of its bars have. That is also what
// removes a ghost note: it is in one bar of many.
import { barKey, type Bar, type Event } from './quantize.ts'

interface Item {
  on: number
  p: string
}

/** Notes matched by pitch and time (ticks) within `tol`. A note is matched once. */
export function score(result: Item[], ref: Item[], tol: number) {
  const byPitch = (list: Item[]) => {
    const map = new Map<string, number[]>()
    for (const n of list) {
      if (!map.has(n.p)) map.set(n.p, [])
      map.get(n.p)!.push(n.on)
    }
    for (const times of map.values()) times.sort((a, b) => a - b)
    return map
  }
  const a = byPitch(result)
  const b = byPitch(ref)
  let tp = 0
  for (const [p, xs] of a) {
    const ys = b.get(p)
    if (!ys) continue
    let j = 0
    for (const x of xs) {
      while (j < ys.length && ys[j]! < x - tol) j++
      if (j < ys.length && ys[j]! <= x + tol) {
        tp++
        j++
      }
    }
  }
  const fp = result.length - tp
  const fn = ref.length - tp
  const precision = result.length ? tp / result.length : 1
  const recall = ref.length ? tp / ref.length : 1
  return { tp, fp, fn, f1: tp ? (2 * precision * recall) / (precision + recall) : 0 }
}

interface Prepared {
  bar: Bar
  /** How many bars of the clip are this one. */
  n: number
  byPitch: Map<string, number[]>
  items: number
}

function prepare(bar: Bar, n: number): Prepared {
  const byPitch = new Map<string, number[]>()
  let items = 0
  for (const e of bar)
    for (const p of e.ps) {
      if (!byPitch.has(p)) byPitch.set(p, [])
      byPitch.get(p)!.push(e.on)
      items++
    }
  return { bar, n, byPitch, items }
}

/** The share of notes of two bars that have no note of the same pitch within `tol` slots. */
function distance(a: Prepared, b: Prepared, tol: number) {
  let miss = 0
  for (const [p, xs] of a.byPitch) {
    const ys = b.byPitch.get(p)
    for (const x of xs) if (!ys?.some((y) => Math.abs(y - x) <= tol)) miss++
  }
  for (const [p, ys] of b.byPitch) {
    const xs = a.byPitch.get(p)
    for (const y of ys) if (!xs?.some((x) => Math.abs(x - y) <= tol)) miss++
  }
  return miss / Math.max(1, a.items + b.items)
}

const median = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!

/** What at least half of the bars of a group (counted with repeats) have, where most have it. */
function vote(members: Prepared[], tol: number, g: number): Bar {
  if (members.length === 1) return members[0]!.bar
  const total = members.reduce((sum, m) => sum + m.n, 0)
  const all = members
    .flatMap((m) => m.bar.flatMap((e) => e.ps.map((p) => ({ on: e.on, p }))))
    .toSorted((a, b) => a.on - b.on)
  const taken: Item[] = []
  const kept: { on: number; dur: number; p: string }[] = []
  for (const it of all) {
    if (taken.some((t) => t.p === it.p && Math.abs(t.on - it.on) <= tol)) continue
    const ons: number[] = []
    const durs: number[] = []
    let weight = 0
    for (const m of members) {
      const hit = m.bar.find((e) => e.ps.includes(it.p) && Math.abs(e.on - it.on) <= tol)
      if (!hit) continue
      weight += m.n
      for (let k = 0; k < m.n; k++) {
        ons.push(hit.on)
        durs.push(hit.dur)
      }
    }
    if (weight * 2 < total) continue
    const on = median(ons)
    taken.push({ on, p: it.p })
    kept.push({ on, dur: Math.min(median(durs), g - on), p: it.p })
  }
  const events = new Map<string, Event>()
  for (const n of kept) {
    const key = `${n.on}|${n.dur}`
    if (!events.has(key)) events.set(key, { on: n.on, dur: n.dur, ps: [] })
    events.get(key)!.ps.push(n.p)
  }
  return [...events.values()]
    .map((e) => ({ ...e, ps: e.ps.toSorted() }))
    .toSorted((a, b) => a.on - b.on || (a.ps[0]! < b.ps[0]! ? -1 : 1) || a.dur - b.dur)
}

/**
 * Groups bars whose notes differ by at most `tau` (share of notes, with `tol` slots of
 * tolerance), most common bars first, and gives every bar the vote of its group.
 */
export function voteBars(bars: Bar[], g: number, tau: number, tol = 1): Bar[] {
  const keys = bars.map(barKey)
  const unique = new Map<string, Prepared>()
  for (const [i, key] of keys.entries()) {
    const found = unique.get(key)
    if (found) found.n++
    else unique.set(key, prepare(bars[i]!, 1))
  }
  const order = [...unique.entries()].toSorted((a, b) => b[1].n - a[1].n)
  const centers: Prepared[] = []
  const groups: Prepared[][] = []
  const groupOf = new Map<string, number>()
  for (const [key, item] of order) {
    let best = -1
    let bestDistance = Infinity
    for (let c = 0; c < centers.length; c++) {
      const d = distance(item, centers[c]!, tol)
      if (d <= tau && d < bestDistance) {
        bestDistance = d
        best = c
      }
    }
    if (best < 0) {
      centers.push(item)
      groups.push([])
      best = centers.length - 1
    }
    groups[best]!.push(item)
    groupOf.set(key, best)
  }
  const voted = groups.map((members) => vote(members, tol, g))
  return keys.map((key) => voted[groupOf.get(key)!]!)
}
