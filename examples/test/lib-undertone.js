// A library from another CDN, for tests: a pattern of undertone on its own scheduler.
import {
  note,
  sound,
  stack,
} from 'https://cdn.jsdelivr.net/npm/@liminal-hq/undertone@0.3.0/dist/index.min.js'

const bass = note('c2 ~ [~ c2] ~').sound('sine').attack(0.001).decay(0.12).release(0.06).gain(0.8)
const hats = sound('white*8').attack(0.001).decay(0.03).release(0.01).gain(0.3).hpf(6000)

stack(bass, hats).loop({ bpm: 110 })
