/*
  Undertone usage example
*/

import {
  note,
  sound,
  stack,
} from 'https://cdn.jsdelivr.net/npm/@liminal-hq/undertone@0.3.0/dist/index.min.js'

const kick = note('c1 ~ [~ c1] ~')
  .sound('sine')
  .attack(0.001)
  .decay(0.12)
  .release(0.06)
  .gain(0.9)
  .slide(0.09)

const snare = stack(
  sound('~ white ~ white').attack(0.001).decay(0.09).release(0.05).gain(0.5).hpf(1600),
  note('~ e2 ~ e2').sound('triangle').attack(0.001).decay(0.05).gain(0.35),
)

const hats = sound('white*8').attack(0.001).decay(0.03).release(0.01).gain('[.45 .2]*4').hpf(6000)

const drums = stack(kick, snare, hats)
const handle = drums.loop({ bpm: 118 })
