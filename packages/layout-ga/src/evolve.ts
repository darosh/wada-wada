// The search: a population of layouts that is bred, generation by generation. It does not run
// by itself: `step` makes one generation, so that whoever calls it can stop, or look, in between.
import { resolve, type Config, type ConfigOverride } from './config.ts'
import { costOf } from './fitness.ts'
import { cross, fromSeed, mutate, scatter } from './operators.ts'
import { clone, prepare, type Individual, type Prepared, type Problem } from './problem.ts'
import { createRng, type Rng } from './rng.ts'

/** A layout as the caller sees it: the anchor of each node. */
export interface Layout {
  cost: number
  cells: Record<string, [q: number, r: number]>
}

export interface Generation {
  /** From 1. */
  generation: number
  /** The most that will be run. */
  generations: number
  /** 0 to 1: how far, by generations, or by the waiting for a better layout, whichever is further. */
  progress: number
  /** The best of this generation. */
  best: Layout
  /** The best of all generations. */
  overall: Layout
  /** Whether `overall` is a new one. */
  improved: boolean
  done: boolean
}

export interface Evolution {
  step(): Generation
  readonly done: boolean
  /** The best so far, before the first step the best of the first population. */
  overall(): Layout
}

export function evolve(problem: Problem, override: ConfigOverride = {}): Evolution {
  const config = resolve(override)
  const p = prepare(problem)
  const rng = createRng(config.ga.seed)
  const score = (ind: Individual) => ((ind.cost = costOf(p, ind, config)), ind)
  const first = initial(p, config, rng)
  // where the search began: a layout is put back there, so that it does not wander about
  const home = centre(first[0]!)
  let population = first.map(score).toSorted(byCost)
  let overall = clone(population[0]!)
  let generation = 0
  let waiting = 0
  let done = false

  const layout = (ind: Individual): Layout => ({ cost: ind.cost, cells: cellsOf(p, ind, home) })

  const pick = () => {
    let best = rng.pick(population)
    for (let k = 1; k < config.ga.tournament; k++) {
      const other = rng.pick(population)
      if (other.cost < best.cost) best = other
    }
    return best
  }

  return {
    get done() {
      return done
    },
    overall: () => layout(overall),
    step() {
      generation++
      const next = population.slice(0, config.ga.elite).map(clone)
      const seen = new Set(next.map(signature))
      let attempts = 0
      while (next.length < config.ga.population && attempts++ < config.ga.population * 5) {
        const a = pick()
        const child =
          rng.next() < config.ga.crossover
            ? mutateSometimes(p, cross(p, a, pick(), rng), config, rng)
            : mutate(p, a, rng, config)
        const key = signature(child)
        // the same layout twice only takes a place
        if (seen.has(key)) continue
        seen.add(key)
        next.push(score(child))
      }
      while (next.length < config.ga.population)
        next.push(score(mutate(p, population[0]!, rng, config)))
      population = next.toSorted(byCost)
      const best = population[0]!
      const improved = best.cost < overall.cost - 1e-9
      if (improved) {
        overall = clone(best)
        waiting = 0
      } else waiting++
      if (waiting && waiting % config.ga.shake === 0)
        population = shake(p, population, config, rng, score)
      done = generation >= config.ga.generations || waiting >= config.ga.stall
      return {
        generation,
        generations: config.ga.generations,
        progress: done
          ? 1
          : Math.max(generation / config.ga.generations, waiting / config.ga.stall),
        best: layout(best),
        overall: layout(overall),
        improved,
        done,
      }
    },
  }
}

const byCost = (a: Individual, b: Individual) => a.cost - b.cost

/** A child of two parents is a mutant too now and then, so that a good pair does not only repeat. */
const mutateSometimes = (p: Prepared, ind: Individual, config: Config, rng: Rng) =>
  rng.next() < 0.5 ? mutate(p, ind, rng, config) : ind

function initial(p: Prepared, config: Config, rng: Rng): Individual[] {
  const size = config.ga.population
  const population: Individual[] = []
  const seeds = p.seeds.map((seed) => fromSeed(p, seed, rng))
  population.push(...seeds)
  const fresh = Math.round(size * config.ga.fresh)
  while (population.length < size - fresh) {
    population.push(seeds.length ? mutate(p, rng.pick(seeds), rng, config) : scatter(p, rng))
  }
  while (population.length < size) population.push(scatter(p, rng))
  return population
}

/** Half of the population made anew, with the best left as they are. */
function shake(
  p: Prepared,
  population: Individual[],
  config: Config,
  rng: Rng,
  score: (ind: Individual) => Individual,
) {
  const keep = population.slice(0, Math.ceil(population.length / 2))
  const best = population[0]!
  const others = population
    .slice(keep.length)
    .map(() => score(rng.next() < 0.5 ? scatter(p, rng) : heavily(p, best, config, rng)))
  return [...keep, ...others].toSorted(byCost)
}

const heavily = (p: Prepared, ind: Individual, config: Config, rng: Rng) => {
  let child = ind
  for (let k = 0; k < Math.max(3, p.ids.length / 4); k++) child = mutate(p, child, rng, config)
  return child
}

/** The same layout, wherever it is: the positions of all nodes from the first. */
function signature({ q, r }: Individual) {
  return q.map((v, i) => `${v - q[0]!},${r[i]! - r[0]!}`).join(' ')
}

const centre = ({ q, r }: Individual) => [
  q.reduce((a, b) => a + b, 0) / (q.length || 1),
  r.reduce((a, b) => a + b, 0) / (r.length || 1),
]

/**
 * The cells by id. Without fixed nodes the layout is moved so that its middle is where the
 * middle of the first one was: it is not put anywhere else, and the view stays where it is.
 */
function cellsOf(p: Prepared, ind: Individual, home: number[]): Layout['cells'] {
  let [dq, dr] = [0, 0]
  if (!p.fixed.some(Boolean) && ind.q.length) {
    const now = centre(ind)
    dq = Math.round(home[0]! - now[0]!)
    dr = Math.round(home[1]! - now[1]!)
  }
  return Object.fromEntries(p.ids.map((id, i) => [id, [ind.q[i]! + dq, ind.r[i]! + dr]]))
}
