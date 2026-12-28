/*
  No Thoughts: a calm noise bed, the Web Audio parts of a bioacoustic instrument.

  Taken from nothoughts-bioacoustics (engine/mix.js and engine/source.js),
  https://fracktron.com/nothoughts/
  Copyright (c) 2026 Fracktron / infectedresearch, MIT License.

  Changes from the original:
    - The page (sliders, modes, dialogs, localStorage), the Web Bluetooth heart
      rate loop, the telemetry and the study URL parameters are left out. What
      is left is the sound: seeded stereo noise, a 10 band EQ, a 0.1 Hz breath,
      a binaural HRTF reflection bus, a purr floor and a limiter.
    - The breath and the HRTF orbit ran in a requestAnimationFrame loop that
      set params. Here they are looped buffers and oscillators that drive the
      params, so they show up on the graph and need no timer.
    - The shape (the shade of the noise) is a slider. 0 is "Canopy", the mode
      "decompress". Moving it runs the code again, as the bands are read once.
*/

/// index.js

const centers = [32, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
const shapes = {
  Canopy: [54, 60, 64, 62, 56, 46, 32, 22, 14, 6],
  Womb: [92, 86, 74, 56, 36, 16, 6, 2, 0, 0],
  Mammal: [84, 82, 74, 62, 46, 26, 8, 6, 10, 4],
  Brown: [88, 81, 70, 58, 48, 37, 30, 22, 15, 10],
  Pink: [62, 62, 62, 62, 62, 62, 62, 62, 62, 62],
  White: [20, 24, 28, 34, 40, 48, 57, 67, 80, 95],
}
const shapeNames = Object.keys(shapes)

/** @slider 0 5 1 */
const shape = 0 // index in shapeNames: Canopy, Womb, Mammal, Brown, Pink, White
const shapeName = shapeNames[shape]
const bands = shapes[shapeName]

/** @info shade */
console.info(shapeName)

/** @slider 0 100 1 */
const volume = 50
const blendScale = 0.55
const breathHz = 0.1 // baroreflex resonance, about 6 breaths a minute
const seed = 1337
const hrtf = true
const purr = false // the 27 and 40.5 Hz floor, for the Mammal shape

// level of one band: squared, then tilted so the lows do not dominate
const bandGain = (i) => (bands[i] / 100) ** 2 * Math.sqrt(800 / centers[i]) * 0.88

const ctx = new AudioContext()
await ctx.audioWorklet.addModule('field-noise-processor.js')

// Output chain: breath -> master -> limiter -> destination
const master = ctx.createGain()
master.gain.value = 0
const breathGain = ctx.createGain()
breathGain.gain.value = 0.85 // plus the breath below, 0.85 .. 1.15

const limiter = ctx.createDynamicsCompressor()
limiter.threshold.value = -10
limiter.knee.value = 18
limiter.ratio.value = 4

breathGain.connect(master)
master.connect(limiter)
limiter.connect(ctx.destination)

// Seeded stereo noise: two independent streams, so the ears are decorrelated
/** @tip Stereo noise */
const src = new AudioWorkletNode(ctx, 'field-noise', {
  outputChannelCount: [2],
  processorOptions: { seed },
})

// 10 band EQ: one bandpass and one gain per octave
const eqSum = ctx.createGain()
eqSum.connect(breathGain)

centers.forEach((hz, i) => {
  const f = ctx.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = Math.min(hz, ctx.sampleRate * 0.44)
  f.Q.value = 1.4
  const g = ctx.createGain()
  g.gain.value = bandGain(i)
  src.connect(f)
  f.connect(g)
  g.connect(eqSum)
})

// The breath: 4.5 s rise and 5.5 s exhale, as one looped buffer of 0..0.3
// that is added to the gain of breathGain.
const breathRate = 8000
const breathLen = Math.round(breathRate / breathHz)
const breathBuf = ctx.createBuffer(1, breathLen, breathRate)
const breathData = breathBuf.getChannelData(0)
for (let n = 0; n < breathLen; n++) {
  const p = n / breathLen
  const v =
    p < 0.45
      ? 0.5 - 0.5 * Math.cos(Math.PI * (p / 0.45))
      : 0.5 + 0.5 * Math.cos(Math.PI * ((p - 0.45) / 0.55))
  breathData[n] = 0.3 * v
}
/** @tip Breath */
const breath = ctx.createBufferSource()
breath.buffer = breathBuf
breath.loop = true
breath.connect(breathGain.gain)
breath.start()

// Binaural envelopment: each channel goes through a delay, a lowpass and an
// HRTF panner, and joins the output a little under the dry bed.
const spatialWet = ctx.createGain()
spatialWet.gain.value = hrtf ? 0.36 : 0
spatialWet.connect(breathGain)

const splitter = ctx.createChannelSplitter(2)
eqSum.connect(splitter)

const arm = (channel, delaySec, lpHz) => {
  const d = ctx.createDelay(0.1)
  d.delayTime.value = delaySec
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = lpHz
  const pan = new PannerNode(ctx, {
    panningModel: 'HRTF',
    distanceModel: 'inverse',
    refDistance: 1.5,
    rolloffFactor: 0.7,
  })
  splitter.connect(d, channel)
  d.connect(lp)
  lp.connect(pan)
  pan.connect(spatialWet)
  return pan
}
const pannerL = arm(0, 0.017, 2400)
const pannerR = arm(1, 0.029, 2100)

// The panners orbit the head very slowly (0.028 and 0.037 Hz). A cosine and a
// sine oscillator make the circle, a gain sets its radius.
const cosine = ctx.createPeriodicWave(new Float32Array([0, 1]), new Float32Array([0, 0]))
const orbit = (pan, hz, radius) => {
  const x = ctx.createOscillator()
  const z = ctx.createOscillator()
  x.setPeriodicWave(cosine)
  z.type = 'sine'
  x.frequency.value = z.frequency.value = hz
  const gx = ctx.createGain()
  const gz = ctx.createGain()
  gx.gain.value = gz.gain.value = radius
  x.connect(gx)
  z.connect(gz)
  gx.connect(pan.positionX)
  gz.connect(pan.positionZ)
  x.start()
  z.start()
}
orbit(pannerL, 0.175 / (2 * Math.PI), 2.8)
orbit(pannerR, 0.232 / (2 * Math.PI), 3.1)
pannerL.positionY.value = 0.6
pannerR.positionY.value = 0.2

// Purr floor: 27 and 40.5 Hz, lowpassed at 48 Hz, clear of 50 and 60 Hz mains
/** @tip Purr */
const purrGain = ctx.createGain()
purrGain.gain.value = purr ? 0.11 : 0
const purrLp = ctx.createBiquadFilter()
purrLp.type = 'lowpass'
purrLp.frequency.value = 48

const o1 = ctx.createOscillator()
const o2 = ctx.createOscillator()
const o2g = ctx.createGain()
o1.frequency.value = 27.0
o2.frequency.value = 40.5
o2g.gain.value = 0.28

const purrEnv = ctx.createGain()
purrEnv.gain.value = 0.78
const purrLfo = ctx.createOscillator()
const purrLfoDepth = ctx.createGain()
purrLfo.frequency.value = 0.25
purrLfoDepth.gain.value = 0.22
purrLfo.connect(purrLfoDepth)
purrLfoDepth.connect(purrEnv.gain)

o1.connect(purrEnv)
o2.connect(o2g)
o2g.connect(purrEnv)
purrEnv.connect(purrLp)
purrLp.connect(purrGain)
purrGain.connect(master)
o1.start()
o2.start()
purrLfo.start()

// Slow fade in
master.gain.setTargetAtTime((volume / 100) * blendScale, ctx.currentTime, 0.45)

/// field-noise-processor.js
// Deterministic seeded stereo noise with independent L/R streams
// (xoshiro128** and a gentle DC blocker).
function rotl(x, k) {
  return ((x << k) | (x >>> (32 - k))) >>> 0
}

function makeRng(seed) {
  let s0 = seed >>> 0 || 0x9e3779b9
  let s1 = Math.imul(s0 ^ 0x85ebca6b, 0xc2b2ae35) >>> 0
  let s2 = Math.imul(s1 ^ 0x27d4eb2f, 0x165667b1) >>> 0
  let s3 = Math.imul(s2 ^ 0x1b873593, 0x9e3779b9) >>> 0
  return () => {
    const res = Math.imul(rotl(Math.imul(s1, 5), 7), 9) >>> 0
    const t = (s1 << 9) >>> 0
    s2 ^= s0
    s3 ^= s1
    s1 ^= s2
    s0 ^= s3
    s2 ^= t
    s3 = rotl(s3, 11)
    return res / 2147483648 - 1
  }
}

class FieldNoise extends AudioWorkletProcessor {
  constructor(options) {
    super()
    const baseSeed = options?.processorOptions?.seed >>> 0 || 1337
    this.rngs = [makeRng(baseSeed), makeRng(baseSeed ^ 0x5bf03635)]
    this.dcX = [0, 0]
    this.dcY = [0, 0]
  }

  process(_, outputs) {
    const out = outputs[0]
    for (let ch = 0; ch < out.length; ch++) {
      const buf = out[ch]
      const rng = this.rngs[ch % this.rngs.length]
      let x1 = this.dcX[ch % 2]
      let y1 = this.dcY[ch % 2]
      for (let i = 0; i < buf.length; i++) {
        const x0 = rng()
        // DC blocking high-pass at about 16 Hz (R = 0.9975)
        const y0 = x0 - x1 + 0.9975 * y1
        x1 = x0
        y1 = y0
        buf[i] = y0 * 0.95
      }
      this.dcX[ch % 2] = x1
      this.dcY[ch % 2] = y1
    }
    return true
  }
}

registerProcessor('field-noise', FieldNoise)

/* @wada
{
  "infos": {
    "shade": {"to":["tip:shape"]}
  },
  "tips": {
    "volume": {"text":"Volume","to":["slider:volume"]},
    "shape": {"text":"Shape","to":["slider:shade","slider:shape"]}
  }
}
*/
