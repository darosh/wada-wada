# @wada-wada/layout-ga

A genetic algorithm that lays a graph out on the hex grid. No DOM and no other wada-wada package, so it runs in a Worker, in Node, and in tests. All tuning is in `src/config.ts`.

```ts
import { evolve } from '@wada-wada/layout-ga'

const evolution = evolve({
  nodes: [{ id: 'osc' }, { id: 'keys', width: 2 }, { id: 'out', fixed: true, at: [0, 0] }],
  edges: [{ from: 'osc', to: 'out' }],
  seeds: [{ osc: [1, 0], keys: [3, 0] }], // layouts to start from, so it is never worse
})
while (!evolution.done) {
  const g = evolution.step() // one generation
  // g.best: best of this generation, g.overall: best so far, g.progress: 0..1
}
```

## Cost (lower is better)

Links are not curves: each is the straight line of cells between two nodes, and what it crosses are the sides of those cells. Counting overlaps is a set lookup.

- group compactness: distance of nodes from the middle of their group (linked components, plus `groups`)
- length of links beyond neighbours, with a power above 1
- overlap: a side of a cell that more than one link runs along
- blocked: a link through the cell of another node
- area of the box, and its distance from 16:10

## Operators

- mutation: swap what is in two cells, a node and another node or an empty cell, near it or anywhere in the box
- crossover: a region of parent A is kept; the others go where parent B has them, or in the nearest hole
- the best go on unchanged, repeated layouts are dropped, and a stalled population is half renewed

Fixed nodes never move, and nodes of width 2 take two cells in a row.

The page runs it in a worker: `apps/web/src/layout-ga/`.
