// A genetic algorithm that lays a graph out on a hex grid. No DOM and no other wada-wada
// package, so it runs in a Worker, in Node, and in tests.
export { GA, WEIGHTS, resolve, type Config, type ConfigOverride } from './config.ts'
export { evolve, type Evolution, type Generation, type Layout } from './evolve.ts'
export { breakdown, costOf, measure, type Breakdown } from './fitness.ts'
export { prepare, type Anchor, type Problem, type ProblemNode } from './problem.ts'
