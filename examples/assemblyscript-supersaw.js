/*
  A supersaw in AssemblyScript, compiled in the page and played by an AudioWorklet.

  The voice is the "knit" oscillator of FM-1 Loom, ported whole: up to seven detuned PolyBLEP saws
  that go to a pulse, spread over the stereo field, a second oscillator (own wave, interval, fine
  tune), a sub and noise, hard sync, FM and a sweep from an envelope, and an analog drift with soft
  edges. Its filter is not part of it here. The envelope of a note and the one that drives the sweep
  are made by the processor, and its parameters are those of the node.

  The voice is written in `super.ts`, a section of this document that the editor shows as
  TypeScript, with the types of AssemblyScript. `import source from './super.ts?raw'` gives its
  text, which the compiler turns into wasm. The AssemblyScript part is under the MPL-2.0 and has its
  credits in its header. Notes come from the clip and from the keyboard.
*/

import { Clock, play } from '@wada-wada/runtime'
import source from './super.ts?raw'

/*
  The compiler (AssemblyScript, Apache-2.0) comes from the CDN, as the bundle of asc.js that
  jsDelivr makes (`/+esm`): its web.js sets up an import map in the document, which a module in
  the sandbox cannot count on. The compiler reads a small piece of wasm that it carries in a
  `data:` URL with `fetch`, and the sandbox does not allow that (connect-src has no `data:`). A
  `data:` URL needs no network, so `fetch` is told how to read one, before the compiler is imported.
*/
const { fetch } = globalThis
globalThis.fetch = (input, init) => {
  const url = String(input instanceof Request ? input.url : input)
  const match = /^data:([^,;]*)(;base64)?,(.*)$/s.exec(url)
  if (!match) return fetch(input, init)
  const [, type, base64, data] = match
  const bytes = base64
    ? Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    : new TextEncoder().encode(decodeURIComponent(data))
  return Promise.resolve(new Response(bytes, { headers: { 'content-type': type || 'text/plain' } }))
}
const asc = await import('https://cdn.jsdelivr.net/npm/assemblyscript@0.28.9/dist/asc.js/+esm')

// The compiler asks for files by name, and hands the result to writeFile
async function compile(source) {
  let wasm
  const log = []
  const { error } = await asc.main(
    ['synth.ts', '--outFile', 'synth.wasm', '-O3', '--runtime', 'stub', '--noAssert'],
    {
      stdout: { write: (text) => log.push(text) },
      stderr: { write: (text) => log.push(text) },
      readFile: (name) => (name === 'synth.ts' ? source : null),
      writeFile: (name, contents) => {
        if (name.endsWith('.wasm')) wasm = contents
      },
      listFiles: () => [],
    },
  )
  if (error || !wasm) throw new Error(`AssemblyScript: ${log.join('') || error}`)
  return WebAssembly.compile(wasm)
}

const context = new AudioContext()
const module = await compile(source)
await context.audioWorklet.addModule('supersaw-processor.js')

// The voices are power-normalised, so a unison peaks well over 1 and a chord more: the room is here
const master = new GainNode(context, { gain: 0.1 })
master.connect(context.destination)

// The sound: where the parameters of the node start (the list is in the processor)
const sound = {
  voices: 3,
  wave: 0, // 0 saw, 0.5 square, 1 narrow pulse
  detune: 0.25, // the unison's spread; with one voice it is a slow drift
  width: 0.5, // how far the pairs of voices are across the field
  osc2Level: 0,
  osc2Interval: 0, // semitones above the pitch of the note
  subLevel: 0,
  noise: 0,
  sync: 0, // osc 2 starts again with every cycle of osc 1
  cross: 0, // osc 2 bends the pitch of osc 1
  sweep: 0, // semitones that the sweep envelope lifts osc 2 at the start of a note, or narrows the pulse by
  sweepTo: 0, // 0 the pitch of osc 2, 1 the width of the pulse
  analog: 0, // drift, softer edges and a little saturation
}

// The generator: one node for all the notes, with the parameters of the synth as its own
const synth = new AudioWorkletNode(context, 'supersaw', {
  numberOfInputs: 0,
  outputChannelCount: [2],
  processorOptions: { module },
  parameterData: sound,
})
synth.connect(master)

let notes = 0

/**
 * A note is a message to the node: it starts at `time` and sounds until it is released
 *
 * @instrument
 * @param {number} time       @time
 * @param {number} frequency  @hz
 * @param {number} [velocity] @velocity  0..1
 * @returns {{ release(time: number): void }}
 */
const playSupersaw = (time, frequency, velocity = 0.8) => {
  const id = notes++
  synth.port.postMessage({ type: 'on', id, time, frequency, velocity })
  return {
    release(at) {
      synth.port.postMessage({ type: 'off', id, time: Math.max(at, time) })
    },
  }
}

// A chord to the cycle, two seconds each
const clock = new Clock(context, { cps: 0.5 })
// play('<[a2,a3,c4,e4] [f2,f3,a3,c4] [c3,c4,e4,g4] [g2,g3,b3,d4]>',
play('<[a3] [f3] [c4] [g3]>',
  playSupersaw, { clock, name: 'chords' })

/// super.ts

/*
  SPDX-License-Identifier: MPL-2.0

  A port to AssemblyScript of the "knit" oscillator of FM-1 Loom (app/dsp/synth.c, MPL-2.0): the
  everyday subtractive voice, without its filter and envelopes.

  The unison is NuSaw's: its detune curve and offsets (the JP-8000's), the pairs across the field,
  and the high-pass that follows the note (brocade's) and keeps the beating out of the bass.
  NuSaw is Copyright (c) Charles Vestal, MIT license, and came here through its FM-1 port,
  fm1-nusaw:

    Permission is hereby granted, free of charge, to any person obtaining a copy of this software
    and associated documentation files (the "Software"), to deal in the Software without
    restriction, including without limitation the rights to use, copy, modify, merge, publish,
    distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
    Software is furnished to do so, subject to the following conditions: The above copyright
    notice and this permission notice shall be included in all copies or substantial portions of
    the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
    PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
    LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
    OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
    IN THE SOFTWARE.

  How it runs: the worklet writes the parameters (the list below, in the order of the processor's
  descriptors) into `params`, and calls `render(frames)`, which splits the block into chunks of 64
  samples, as the original does. At the start of a chunk the parameters become increments and
  gains; inside it only the per-sample state moves. The left and right output are read back from
  `left()` and `right()`.

  The sample rate: the original ran at 44100 Hz with chunks of 64 samples, and its constants of
  time (the drift's walks and how often it picks a target, the softness of the analog edges) were
  made for that. `init(sampleRate)` takes the rate of the context, and those constants are
  worked out again from it, so they last as long in seconds at any rate. Everything else is a
  fraction of the rate (increments, the high-pass) and needs nothing.
*/

const DESIGN_RATE: f32 = 44100.0
const CHUNK: i32 = 64
const MAX: i32 = 7
const FRAMES: i32 = 1024

// The parameters, as the processor lists them
const P_FREQUENCY = 0 // Hz
const P_VOICES = 1 // 1..7
const P_WAVE = 2 // 0 saw .. 0.5 square .. 1 pulse of 10 %
const P_DETUNE = 3 // 0..1; with one voice the depth of a slow drift, up to 12 cents
const P_WIDTH = 4 // 0..1
const P_OSC1_LEVEL = 5 // 0..1
const P_OSC2_LEVEL = 6 // 0..1
const P_OSC2_INTERVAL = 7 // semitones
const P_OSC2_FINE = 8 // cents
const P_OSC2_WAVE = 9 // 0 the wave of osc 1, 1 its own shape, 2 triangle, 3 sine
const P_OSC2_SHAPE = 10 // 0..1, as `wave`, for osc 2's own shape
const P_SUB_LEVEL = 11 // 0..1
const P_SUB_TYPE = 12 // 0 sine, 1 square, 2 low square, 3 low pulse
const P_NOISE = 13 // 0..1
const P_SYNC = 14 // 0 or 1
const P_CROSS = 15 // 0..1: osc 2 bends osc 1's pitch (FM)
const P_SWEEP = 16 // semitones, at the full level of the envelope
const P_SWEEP_TO = 17 // 0 osc 2's pitch, 1 the width of the pulse
const P_MOD_ENV = 18 // 0..1: the level of the envelope that the sweep follows
const P_ANALOG = 19 // 0..1
const COUNT = 20

// The voices' detune offsets by pairs (n / 2), the JP-8000's: seven to a row
const COEF: StaticArray<f32> = [
  0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
  0.0, 1.0, -1.0, 0.0, 0.0, 0.0, 0.0,
  0.0, 1.0 / 3.0, -1.0 / 3.0, 1.0, -1.0, 0.0, 0.0,
  0.0, 128.0 / 720.0, -128.0 / 720.0, 408.0 / 720.0, -412.0 / 720.0, 704.0 / 720.0, -1.0,
]

// How the two walks of the analog drift are mixed into each oscillator: the voices, osc 2, the sub
const ANALOG_MIX: StaticArray<f32> = [
  0.4, 0.3, -0.9, 0.2, 0.7, -0.6, -0.3, -0.9, 1.0, 0.4, -0.6, 0.8, 0.2, -1.0, 0.8, 0.6, -0.5, 0.5,
]

const params = new StaticArray<f32>(COUNT)
const outL = new StaticArray<f32>(FRAMES)
const outR = new StaticArray<f32>(FRAMES)
const x2 = new StaticArray<f32>(CHUNK) // osc 2 alone, for the sync and the FM
const phase = new StaticArray<f32>(9) // osc 1's voices, osc 2 (7), the sub (8)
const step = new StaticArray<f32>(MAX)
const gainL = new StaticArray<f32>(MAX)
const gainR = new StaticArray<f32>(MAX)
const pairL = new StaticArray<f32>(4) // a pair's gains from the centre out
const pairR = new StaticArray<f32>(4)
const hp = new StaticArray<f32>(4) // the high-pass: low and band, left then right
const soft = new StaticArray<f32>(2) // analog's softer edges: a low-pass each side
const walk = new StaticArray<f32>(2) // analog's two slow random walks

let rate: f32 = DESIGN_RATE
let scale: f32 = 1.0 // DESIGN_RATE / rate: a chunk is that much longer than the design's, in samples per second
let scaleRoot: f32 = 1.0
let rng: u32 = 2463534242

// What a chunk's preparation leaves for its run
let n: i32 = 7
let base: f32 = 0.0 // the note's increment
let spread: f32 = 0.0 // the unison's, per unit of offset
let mix: f32 = 0.0 // 0 saw .. 1 pulse
let width1: f32 = 0.5 // the pulse's width
let voiceGain: f32 = 1.0
let hpCoef: f32 = 0.0
let drift: f32 = 1.0 // the factor of a single voice's drift
let driftNow: f32 = 0.0 // cents
let driftTarget: f32 = 0.0
let driftLeft: f32 = 0.0 // seconds to the next target

function next(): u32 {
  rng ^= rng << 13
  rng ^= rng >> 17
  rng ^= rng << 5
  return rng
}
function frand(): f32 { return <f32>(<i32>next()) * (1.0 / 2147483648.0) } // -1..1
function rand01(): f32 { return <f32>(next() >> 8) * (1.0 / 16777216.0) }
function clamp(x: f32, lo: f32, hi: f32): f32 { return Mathf.min(Mathf.max(x, lo), hi) }
function exp2(x: f32): f32 { return Mathf.pow(2.0, x) }
function flush(x: f32): f32 { return Mathf.abs(x) < 1e-20 ? 0.0 : x } // no denormals in a filter that runs out
function soft3(x: f32): f32 { // a cubic soft clip: linear near 0, flat at +-1.5
  const y = clamp(x, -1.5, 1.5)
  return y - y * y * y * (4.0 / 27.0)
}

// NuSaw's detune curve: fine at first, wide at the end
function curve(x: f32): f32 {
  if (x < 0.1) return x * 0.2
  if (x < 0.5) return 0.02 + (x - 0.1) * 0.575
  return 0.25 + (x - 0.5) * 1.5
}

// The PolyBLEP residual at phase t, step dt
function blep(t: f32, dt: f32): f32 {
  if (t < dt) {
    t /= dt
    return t + t - t * t - 1.0
  }
  if (t > 1.0 - dt) {
    t = (t - 1.0) / dt
    return t * t + t + t + 1.0
  }
  return 0.0
}

// The same for the corners of a triangle (the saw's residual, integrated)
function blamp(t: f32, dt: f32): f32 {
  if (t < dt) {
    t = t / dt - 1.0
    return -t * t * t * (1.0 / 3.0)
  }
  if (t > 1.0 - dt) {
    t = (t - 1.0) / dt + 1.0
    return t * t * t * (1.0 / 3.0)
  }
  return 0.0
}

/*
  A saw that goes to a pulse by `mix` (0..1) at width `pw`: a pulse is a saw less the saw a width
  on (q = p + 1 - pw, wrapped), so the blend is 2p - 2 mix q + (2 mix (1 - pw) - 1), less the saw's
  residual at p, plus mix the residual at q. The pulse's high part comes after its low one, in step
  with the saw, so the morph keeps its level.
*/
function saw(p: f32, d: f32, mix: f32, pw: f32): f32 {
  if (mix <= 0.0) return 2.0 * p - 1.0 - blep(p, d)
  let q = p + 1.0 - pw
  if (q >= 1.0) q -= 1.0
  return 2.0 * p - 2.0 * mix * q + 2.0 * mix * (1.0 - pw) - 1.0 - blep(p, d) + mix * blep(q, d)
}

function analogFactor(k: i32): f32 { // the drift's factor for oscillator k: up to 6 cents at the top
  return 1.0 + P(P_ANALOG) * 0.003466 * (ANALOG_MIX[2 * k] * walk[0] + ANALOG_MIX[2 * k + 1] * walk[1])
}

function P(i: i32): f32 { return params[i] }

export function paramCount(): i32 { return COUNT }
export function paramsAt(): usize { return changetype<usize>(params) }
export function left(): usize { return changetype<usize>(outL) }
export function right(): usize { return changetype<usize>(outR) }
export function frames(): i32 { return FRAMES }

// The context's sample rate, once, before anything is rendered
export function init(sampleRate: f32): void {
  rate = sampleRate
  scale = DESIGN_RATE / sampleRate
  scaleRoot = Mathf.sqrt(scale)
  reset()
}

// A fresh note: the voices' phases at random, the state cleared
export function reset(): void {
  for (let k = 0; k < MAX; k++) phase[k] = rand01()
  phase[7] = rand01()
  phase[8] = 0.0
  for (let k = 0; k < 4; k++) hp[k] = 0.0
  soft[0] = 0.0
  soft[1] = 0.0
  walk[0] = 0.0
  walk[1] = 0.0
  driftNow = 0.0
  driftTarget = 0.0
  driftLeft = 0.0
}

// What the parameters make of this chunk, and the things that move by themselves: the drift
function prepare(): void {
  n = <i32>clamp(Mathf.round(P(P_VOICES)), 1.0, <f32>MAX)
  base = Mathf.min(P(P_FREQUENCY) / rate, 0.45)
  spread = n > 1 ? base * 0.1102 * curve(P(P_DETUNE)) : 0.0

  const wave = P(P_WAVE)
  if (wave < 0.5) {
    mix = wave * 2.0
    width1 = 0.5
  } else {
    mix = 1.0
    width1 = 0.5 - (wave - 0.5) * 0.8
  }

  // pairs of voices, the upper towards the right and the lower the left, further out as width opens
  const pairs = n / 2
  const width = P(P_WIDTH)
  for (let k = 1; k <= 3; k++) {
    const a: f32 = (1.0 + (pairs > 0 ? <f32>(k < pairs ? k : pairs) / <f32>pairs * width : 0.0)) * 0.78539816
    pairL[k] = Mathf.cos(a) * 1.41421356
    pairR[k] = Mathf.sin(a) * 1.41421356
  }
  voiceGain = 1.0 / Mathf.sqrt(<f32>n)
  hpCoef = Mathf.min(2.07345 * base, 0.9) // 12 dB, at a third of the note

  // the analog's walks, and a single voice's drift: toward a new target every 0.37 s, slowly
  if (P(P_ANALOG) > 0.0) {
    walk[0] += -walk[0] * 0.003 * scale + frand() * 0.134 * scaleRoot
    walk[1] += -walk[1] * 0.005 * scale + frand() * 0.17 * scaleRoot
  }
  const depth: f32 = n == 1 ? P(P_DETUNE) * 12.0 : 0.0
  if (depth <= 0.0) {
    drift = 1.0
  } else {
    driftLeft -= <f32>CHUNK / rate
    if (driftLeft <= 0.0) {
      driftTarget = frand() * depth
      driftLeft += 256.0 * <f32>CHUNK / DESIGN_RATE
    }
    driftNow += (driftTarget - driftNow) * (1.0 - Mathf.pow(0.99, scale))
    drift = exp2(driftNow * (1.0 / 1200.0))
  }
}

// One chunk of m samples, from `at` in the output
function run(at: i32, m: i32): void {
  const analog = P(P_ANALOG) > 0.0
  const stereo = P(P_WIDTH) > 0.001 && n > 1

  // the Mod page: the sweep follows the envelope
  const sweep = P(P_SWEEP)
  const level = P(P_MOD_ENV)
  const sweepsWidth = P(P_SWEEP_TO) >= 0.5 && sweep > 0.0
  const pw: f32 = sweepsWidth ? Mathf.max(0.05, width1 - sweep * (0.45 / 48.0) * level) : width1
  const sync = P(P_SYNC) >= 0.5
  const cross = P(P_CROSS)
  const modded = sync || cross > 0.0 || sweep > 0.0

  // osc 1's voices: the centre, then the pairs
  const row = (n / 2) * 7
  const g = voiceGain * P(P_OSC1_LEVEL)
  for (let k = 0; k < n; k++) {
    step[k] = clamp((base + COEF[row + k] * spread) * drift * (analog ? analogFactor(k) : 1.0), 1e-6, 0.45)
    let l = g
    let r = g
    if ((k > 0 || (n & 1) == 0) && stereo) {
      // an even count's last voice has no lower one: the centre is its partner, on the left
      const j: i32 = k > 0 ? (k + 1) >> 1 : n >> 1
      l = g * ((k & 1) == 0 ? pairR[j] : pairL[j])
      r = g * ((k & 1) == 0 ? pairL[j] : pairR[j])
    }
    gainL[k] = l
    gainR[k] = r
  }

  // osc 2's own wave and increment
  const o2level = P(P_OSC2_LEVEL)
  const o2wave = <i32>Mathf.round(P(P_OSC2_WAVE))
  const o2inc: f32 = Mathf.min(
    base * exp2((P(P_OSC2_INTERVAL) + P(P_OSC2_FINE) * 0.01) * (1.0 / 12.0) + P(P_DETUNE) * (20.0 / 1200.0)),
    0.45,
  )
  const dr2: f32 = drift * (analog ? analogFactor(7) : 1.0)
  const drSub: f32 = drift * (analog ? analogFactor(8) : 1.0)
  let m2: f32 = mix
  let w2: f32 = pw
  if (o2wave == 1) {
    const s = P(P_OSC2_SHAPE)
    m2 = s < 0.5 ? s * 2.0 : 1.0
    w2 = s < 0.5 ? 0.5 : 0.5 - (s - 0.5) * 0.8
  }

  // with the Mod page, osc 2 comes first and alone: osc 1 may read it
  let fm: f32 = 0.0
  const alone = modded && (o2level > 0.0 || cross > 0.0)
  if (alone) {
    const d2 = clamp(o2inc * dr2 * (sweep > 0.0 && !sweepsWidth ? exp2(sweep * (1.0 / 12.0) * level) : 1.0), 1e-6, 0.45)
    osc2Alone(d2, phase[0], step[0], sync, m2, w2, o2wave, m)
    fm = cross * cross * 6.0
  }

  for (let k = 0; k < n; k++) {
    let p = phase[k]
    const l = gainL[k]
    const r = gainR[k]
    for (let i = 0; i < m; i++) {
      // with FM, osc 1's step moves with osc 2 every sample
      const d: f32 = fm > 0.0 ? clamp(step[k] * (1.0 + fm * x2[i]), 1e-6, 0.45) : step[k]
      p += d
      if (p >= 1.0) p -= 1.0
      const x = saw(p, d, mix, pw)
      if (k == 0) {
        outL[at + i] = x * l
        outR[at + i] = x * r
      } else {
        outL[at + i] += x * l
        outR[at + i] += x * r
      }
    }
    phase[k] = p
  }

  // the high-pass keeps a unison's beating out of the bass
  if (n > 1) {
    for (let ch = 0; ch < 2; ch++) {
      let lo = hp[ch * 2]
      let band = hp[ch * 2 + 1]
      for (let i = 0; i < m; i++) {
        const x = ch == 0 ? outL[at + i] : outR[at + i]
        const h: f32 = x - lo - 1.4 * band
        band += hpCoef * h
        lo += hpCoef * band
        if (ch == 0) outL[at + i] = h
        else outR[at + i] = h
      }
      hp[ch * 2] = flush(lo)
      hp[ch * 2 + 1] = flush(band)
    }
  }

  // osc 2, in the middle
  if (o2level > 0.0) {
    if (alone) {
      for (let i = 0; i < m; i++) {
        outL[at + i] += x2[i] * o2level
        outR[at + i] += x2[i] * o2level
      }
    } else {
      const d = clamp(o2inc * dr2, 1e-6, 0.45)
      let p = phase[7]
      for (let i = 0; i < m; i++) {
        p += d
        if (p >= 1.0) p -= 1.0
        let x: f32
        if (o2wave == 3) {
          x = Mathf.sin(p * 6.2831853)
        } else if (o2wave == 2) {
          const q: f32 = p < 0.5 ? p + 0.5 : p - 0.5
          x = (p < 0.5 ? 4.0 * p - 1.0 : 3.0 - 4.0 * p) + 5.0 * d * (blamp(p, d) - blamp(q, d))
        } else {
          x = saw(p, d, m2, w2)
        }
        outL[at + i] += x * o2level
        outR[at + i] += x * o2level
      }
      phase[7] = p
    }
  }

  // the sub, a sine an octave down, a square, or two octaves down a square or a narrow pulse; and the noise
  const subLevel = P(P_SUB_LEVEL)
  const subType = <i32>Mathf.round(P(P_SUB_TYPE))
  const noise = P(P_NOISE) * 0.5
  if (subLevel > 0.0 || noise > 0.0) {
    const square = subType > 0 && subLevel > 0.0
    const low = subType >= 2
    const d = Mathf.min(base * 0.5 * drSub * (square && low ? 0.5 : 1.0), 0.45)
    const sw: f32 = subType == 3 ? 0.25 : 0.5
    const gs = square ? subLevel * 0.7 : subLevel
    let p = phase[8]
    for (let i = 0; i < m; i++) {
      p += d
      if (p >= 1.0) p -= 1.0
      const s: f32 = square ? saw(p, d, 1.0, sw) : Mathf.sin(p * 6.2831853)
      const x = s * gs + frand() * noise
      outL[at + i] += x
      outR[at + i] += x
    }
    phase[8] = p
  }

  // analog, last: softer edges (a low-pass that opens to about 11 kHz) and a little saturation
  if (analog) {
    const a = P(P_ANALOG)
    const edge: f32 = 1.0 - Mathf.pow(0.2 * a, scale) // 1 - 0.2a a sample at the design's rate, as much of a second here
    const dv: f32 = 0.25 + 0.2 * a
    for (let ch = 0; ch < 2; ch++) {
      let y = soft[ch]
      for (let i = 0; i < m; i++) {
        y += ((ch == 0 ? outL[at + i] : outR[at + i]) - y) * edge
        const x: f32 = y + (soft3(y * dv) / dv - y) * a
        if (ch == 0) outL[at + i] = x
        else outR[at + i] = x
      }
      soft[ch] = flush(y)
    }
  }
}

// A jump h, t of a sample before sample i, in the residual of osc 2's buffer
function jump(i: i32, h: f32, t: f32): void {
  x2[i] += h * 0.5 * (2.0 * t - t * t - 1.0)
  if (i > 0) x2[i - 1] += h * 0.5 * (t - 1.0) * (t - 1.0)
}

// Osc 2's wave at phase p, with no residuals: for the corners that the sync makes
function plain(p: f32, wave: i32, mm: f32, a: f32, c: f32): f32 {
  if (wave == 3) return Mathf.sin(p * 6.2831853)
  if (wave == 2) return p < 0.5 ? 4.0 * p - 1.0 : 3.0 - 4.0 * p
  let q = p + a
  if (q >= 1.0) q -= 1.0
  return 2.0 * p - mm * q + c
}

/*
  Osc 2 alone into x2, synced to osc 1's centre voice (pm its phase and dm its step) or not. Its
  own edges and the sync's jumps get the PolyBLEP from the wave's plain values; the triangle's
  corners are left as they are.
*/
function osc2Alone(d: f32, pm0: f32, dm: f32, sync: bool, m2: f32, w2: f32, o2wave: i32, m: i32): void {
  const wave: i32 = o2wave > 1 ? o2wave : 0
  const edges = wave == 0
  const pulse = edges && m2 > 0.0
  const a: f32 = 1.0 - w2
  const mm: f32 = 2.0 * m2
  const c: f32 = mm * (1.0 - w2) - 1.0
  let p = phase[7]
  let pm = pm0
  for (let i = 0; i < m; i++) {
    const pu = p + d
    let since: f32 = -1.0 // osc 1's wrap, in samples ago; -1 none
    let pe = pu
    if (sync) {
      pm += dm
      if (pm >= 1.0) {
        pm -= 1.0
        since = pm / dm
        pe = pu - since * d
      }
    }
    x2[i] = 0.0
    if (edges && pe >= 1.0) jump(i, -2.0, (pu - 1.0) / d)
    if (pulse) {
      if (p < w2 && pe >= w2) jump(i, mm, (pu - w2) / d)
      else if (pe >= 1.0 + w2) jump(i, mm, (pu - 1.0 - w2) / d)
    }
    if (since >= 0.0) {
      // from where it was to the start of the wave
      const was = pe >= 1.0 ? pe - 1.0 : pe
      jump(i, plain(0.0, wave, mm, a, c) - plain(was, wave, mm, a, c), since)
      p = since * d
    } else {
      p = pu >= 1.0 ? pu - 1.0 : pu
    }
    x2[i] += plain(p, wave, mm, a, c)
  }
  phase[7] = p
}

// A block of m frames, in chunks
export function render(m: i32): void {
  let at = 0
  while (at < m) {
    const len = m - at < CHUNK ? m - at : CHUNK
    prepare()
    run(at, len)
    at += len
  }
}

/// supersaw-processor.js

/*
  The parameters of the voice, in the order that `super.ts` reads them: the worklet copies each
  one into the memory of a voice before it renders it. Two of them are not parameters of the node
  but of a note: `frequency` is the note's, and `modEnv` is the level of the sweep's envelope,
  which starts at 1 with the note and falls.
*/
const order = [
  'frequency',
  'voices',
  'wave',
  'detune',
  'width',
  'osc1Level',
  'osc2Level',
  'osc2Interval',
  'osc2Fine',
  'osc2Wave',
  'osc2Shape',
  'subLevel',
  'subType',
  'noise',
  'sync',
  'cross',
  'sweep',
  'sweepTo',
  'modEnv',
  'analog',
]

/*
  What the node shows as its own: the voice's ranges are those of the knobs of the original, and
  the envelope of a note is here, with the sweep's time. All k-rate, one value to a block, which
  is what the voice uses of them: a chunk of 64 samples makes its increments from the values it
  finds. Times are in seconds.
*/
const parameters = [
  { name: 'voices', defaultValue: 3, minValue: 1, maxValue: 7 },
  { name: 'wave', defaultValue: 0, minValue: 0, maxValue: 1 },
  { name: 'detune', defaultValue: 0.25, minValue: 0, maxValue: 1 },
  { name: 'width', defaultValue: 0.5, minValue: 0, maxValue: 1 },
  { name: 'osc1Level', defaultValue: 1, minValue: 0, maxValue: 1 },
  { name: 'osc2Level', defaultValue: 0, minValue: 0, maxValue: 1 },
  { name: 'osc2Interval', defaultValue: 0, minValue: -24, maxValue: 24 },
  { name: 'osc2Fine', defaultValue: 0, minValue: -50, maxValue: 50 },
  { name: 'osc2Wave', defaultValue: 0, minValue: 0, maxValue: 3 },
  { name: 'osc2Shape', defaultValue: 0, minValue: 0, maxValue: 1 },
  { name: 'subLevel', defaultValue: 0, minValue: 0, maxValue: 1 },
  { name: 'subType', defaultValue: 0, minValue: 0, maxValue: 3 },
  { name: 'noise', defaultValue: 0, minValue: 0, maxValue: 1 },
  { name: 'sync', defaultValue: 0, minValue: 0, maxValue: 1 },
  { name: 'cross', defaultValue: 0, minValue: 0, maxValue: 1 },
  { name: 'sweep', defaultValue: 0, minValue: 0, maxValue: 48 },
  { name: 'sweepTo', defaultValue: 0, minValue: 0, maxValue: 1 },
  { name: 'sweepTime', defaultValue: 0.25, minValue: 0.01, maxValue: 10 },
  { name: 'analog', defaultValue: 0, minValue: 0, maxValue: 1 },
  { name: 'attack', defaultValue: 0.02, minValue: 0.001, maxValue: 10 },
  { name: 'decay', defaultValue: 0.3, minValue: 0.001, maxValue: 10 },
  { name: 'sustain', defaultValue: 0.6, minValue: 0, maxValue: 1 },
  { name: 'release', defaultValue: 0.12, minValue: 0.001, maxValue: 10 },
].map((descriptor) => ({ ...descriptor, automationRate: 'k-rate' }))

const POLYPHONY = 16

class SupersawProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return parameters
  }

  constructor({ processorOptions: { module } }) {
    super()
    this.module = module
    this.voices = [] // made when a note needs one
    this.events = [] // notes to start and to release, by time
    this.age = 0
    this.port.onmessage = ({ data }) => {
      this.events.push(data)
      this.events.sort((a, b) => a.time - b.time)
    }
  }

  /** A voice: its own wasm instance (the voice keeps its state in the module), and the state of its note. */
  makeVoice() {
    const { exports: wasm } = new WebAssembly.Instance(this.module, { env: { abort() {} } })
    if (wasm.paramCount() !== order.length) throw new Error('super.ts and the processor disagree on the parameters')
    // the sample rate of the context: the voice works out its times from it
    wasm.init(sampleRate)
    const voice = {
      wasm,
      memory: undefined,
      id: -1,
      stage: 'free', // attack, decay, release
      level: 0,
      mod: 0,
      frequency: 440,
      velocity: 0,
      age: 0,
    }
    this.voices.push(voice)
    return voice
  }

  /** The voice for a note: a free one, or the one that has sounded longest. */
  take() {
    let voice = this.voices.find((v) => v.stage === 'free')
    if (!voice && this.voices.length < POLYPHONY) voice = this.makeVoice()
    return voice ?? this.voices.reduce((oldest, v) => (v.age < oldest.age ? v : oldest))
  }

  process(_inputs, outputs, values) {
    const [left, right] = outputs[0]
    const frames = left.length
    const seconds = frames / sampleRate
    const one = (name) => values[name][0]

    // the notes that come in this block start now, to the block
    while (this.events.length && this.events[0].time < currentTime + seconds) {
      const event = this.events.shift()
      if (event.type === 'on') {
        const voice = this.take()
        voice.wasm.reset()
        Object.assign(voice, {
          id: event.id,
          stage: 'attack',
          level: 0,
          mod: 1,
          frequency: event.frequency,
          velocity: event.velocity,
          age: ++this.age,
        })
      } else {
        const voice = this.voices.find((v) => v.id === event.id && v.stage !== 'free')
        if (voice) voice.stage = 'release'
      }
    }

    const attack = one('attack')
    const decay = one('decay')
    const sustain = one('sustain')
    const release = one('release')
    const sweepTime = one('sweepTime')
    for (const voice of this.voices) {
      if (voice.stage === 'free') continue
      const { wasm } = voice
      if (frames > wasm.frames()) return false

      // the envelope of the note: a line up, a fall to the sustain, a fall to nothing
      const before = voice.level
      if (voice.stage === 'attack') {
        voice.level += (voice.velocity * seconds) / attack
        if (voice.level >= voice.velocity) {
          voice.level = voice.velocity
          voice.stage = 'decay'
        }
      } else if (voice.stage === 'decay') {
        const target = voice.velocity * sustain
        voice.level = target + (voice.level - target) * Math.exp(-seconds / decay)
      } else {
        voice.level *= Math.exp(-seconds / release)
      }
      voice.mod *= Math.exp(-seconds / sweepTime)

      // the views are made again if the memory has moved: they would be detached
      const memory = wasm.memory.buffer
      if (memory !== voice.memory) {
        voice.memory = memory
        voice.params = new Float32Array(memory, wasm.paramsAt(), order.length)
        voice.left = new Float32Array(memory, wasm.left(), wasm.frames())
        voice.right = new Float32Array(memory, wasm.right(), wasm.frames())
      }
      order.forEach((name, i) => {
        voice.params[i] = name === 'frequency' ? voice.frequency : name === 'modEnv' ? voice.mod : one(name)
      })
      wasm.render(frames)

      // added to the output, the envelope's line from where the block began to where it ends
      for (let i = 0; i < frames; i++) {
        const gain = before + ((voice.level - before) * (i + 1)) / frames
        left[i] += voice.left[i] * gain
        right[i] += voice.right[i] * gain
      }
      if (voice.stage === 'release' && voice.level < 1e-4) voice.stage = 'free'
    }
    return true
  }
}

registerProcessor('supersaw', SupersawProcessor)

/* @wada
{
  "keyboards": {
    "keys": { "instruments": ["playSupersaw"] }
  }
}
*/
