/*
  Tuna.js usage example.
  Right bells through Tuna's chorus, delay, reverb and compressor
*/

import Tuna from 'https://cdn.jsdelivr.net/npm/tunajs@1.1.3/dist/tuna.js'

const ctx = new AudioContext()
const tuna = new Tuna(ctx)

const bus = new GainNode(ctx, { gain: 0.5 })

const chorus = new tuna.Chorus({
  rate: 1.5, // Hz of the modulation
  feedback: 0.3,
  delay: 0.0345, // seconds
  depth: 0.7,
  bypass: 0,
})

const delay = new tuna.Delay({
  delayTime: 360, // ms
  feedback: 0.35,
  cutoff: 3500, // low pass in the feedback loop, so the echoes get darker
  wetLevel: 0.4,
  dryLevel: 1,
  bypass: 0,
})

function impulseUrl(seconds, decay) {
  const rate = ctx.sampleRate
  const length = Math.floor(rate * seconds)
  const data = new DataView(new ArrayBuffer(44 + length * 4))
  const text = (at, string) => [...string].forEach((c, i) => data.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  data.setUint32(4, 36 + length * 4, true)
  text(8, 'WAVEfmt ')
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true) // PCM
  data.setUint16(22, 2, true) // stereo
  data.setUint32(24, rate, true)
  data.setUint32(28, rate * 4, true)
  data.setUint16(32, 4, true)
  data.setUint16(34, 16, true)
  text(36, 'data')
  data.setUint32(40, length * 4, true)
  for (let i = 0; i < length * 2; i++) {
    const t = Math.floor(i / 2) / length
    const sample = (Math.random() * 2 - 1) * Math.exp(-decay * t)
    data.setInt16(44 + i * 2, Math.round(sample * 32767), true)
  }
  return URL.createObjectURL(new Blob([data], { type: 'audio/wav' }))
}

const reverb = new tuna.Convolver({
  // Alternative to:
  // impulse: 'https://cdn.jsdelivr.net/npm/tunajs@1.1.3/impulses/Sweetspot1M.wav',
  impulse: impulseUrl(2, 6),
  highCut: 14000,
  lowCut: 100,
  wetLevel: 0.6,
  dryLevel: 1,
  level: 1,
  bypass: 0,
})

const compressor = new tuna.Compressor({
  threshold: -24,
  makeupGain: 2,
  attack: 5,
  release: 250,
  ratio: 4,
  knee: 5,
  automakeup: false,
  bypass: 0,
})

bus.connect(chorus)
chorus.connect(delay)
delay.connect(reverb)
reverb.connect(compressor)
compressor.connect(ctx.destination)

// A struck bell is a few partials that are not multiples of the pitch, and die away
// by themselves, the high ones first. Each is a [ratio to the pitch, level, ring in seconds].

/** One bell strike from partials. Nothing holds it: it rings out. */
function additive(partials) {
  return (time, frequency, velocity) => {
    const out = new GainNode(ctx, { gain: 0.3 * velocity })
    out.connect(bus)
    for (const [ratio, level, ring] of partials) {
      const osc = new OscillatorNode(ctx, { frequency: frequency * ratio })
      const env = new GainNode(ctx, { gain: 0 })
      env.gain.setValueAtTime(0, time)
      env.gain.linearRampToValueAtTime(level, time + 0.002)
      env.gain.exponentialRampToValueAtTime(0.0001, time + ring)
      osc.connect(env).connect(out)
      osc.start(time)
      osc.stop(time + ring)
    }
  }
}

/** A bell from frequency modulation: an inharmonic modulator, whose depth dies away faster. */
function fm(ratio, index, ring) {
  return (time, frequency, velocity) => {
    const carrier = new OscillatorNode(ctx, { frequency })
    const modulator = new OscillatorNode(ctx, { frequency: frequency * ratio })
    const depth = new GainNode(ctx, { gain: 0 })
    depth.gain.setValueAtTime(frequency * index, time)
    depth.gain.exponentialRampToValueAtTime(0.01, time + ring * 0.6)
    const env = new GainNode(ctx, { gain: 0 })
    env.gain.setValueAtTime(0, time)
    env.gain.linearRampToValueAtTime(0.3 * velocity, time + 0.002)
    env.gain.exponentialRampToValueAtTime(0.0001, time + ring)
    modulator.connect(depth).connect(carrier.frequency)
    carrier.connect(env).connect(bus)
    for (const osc of [carrier, modulator]) {
      osc.start(time)
      osc.stop(time + ring)
    }
  }
}

const bells = {
  tubular: additive([
    [1, 1, 4],
    [2.76, 0.6, 3],
    [5.4, 0.35, 2],
    [8.93, 0.2, 1.2],
  ]),
  // the hum, prime, minor third, fifth and nominal of a cast bell
  church: additive([
    [0.5, 0.5, 6],
    [1, 1, 5],
    [1.2, 0.6, 4],
    [1.5, 0.4, 3.5],
    [2, 0.5, 3],
    [2.5, 0.2, 2],
  ]),
  glockenspiel: additive([
    [1, 1, 1.6],
    [3.9, 0.5, 0.9],
    [9.3, 0.25, 0.4],
  ]),
  musicBox: additive([
    [1, 1, 1],
    [2.4, 0.4, 0.6],
    [4.1, 0.3, 0.3],
  ]),
  gamelan: additive([
    [1, 1, 4.5],
    [1.47, 0.5, 3.5],
    [2.09, 0.4, 2.5],
    [2.56, 0.3, 2],
  ]),
  handbell: additive([
    [1, 1, 3],
    [2, 0.7, 2.5],
    [3, 0.35, 1.8],
    [4.2, 0.2, 1],
  ]),
  fmBell: fm(3.5, 2.5, 4),
  fmChime: fm(1.4, 4, 3),
}

/**
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @param {number} [velocity]  @velocity  0..1
 */
const playTubular = (time, frequency, velocity = 1) => bells.tubular(time, frequency, velocity)

/**
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @param {number} [velocity]  @velocity  0..1
 */
const playChurch = (time, frequency, velocity = 1) => bells.church(time, frequency, velocity)

/**
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @param {number} [velocity]  @velocity  0..1
 */
const playGlockenspiel = (time, frequency, velocity = 1) =>
  bells.glockenspiel(time, frequency, velocity)

/**
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @param {number} [velocity]  @velocity  0..1
 */
const playMusicBox = (time, frequency, velocity = 1) => bells.musicBox(time, frequency, velocity)

/**
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @param {number} [velocity]  @velocity  0..1
 */
const playGamelan = (time, frequency, velocity = 1) => bells.gamelan(time, frequency, velocity)

/**
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @param {number} [velocity]  @velocity  0..1
 */
const playHandbell = (time, frequency, velocity = 1) => bells.handbell(time, frequency, velocity)

/**
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @param {number} [velocity]  @velocity  0..1
 */
const playFmBell = (time, frequency, velocity = 1) => bells.fmBell(time, frequency, velocity)

/**
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @param {number} [velocity]  @velocity  0..1
 */
const playFmChime = (time, frequency, velocity = 1) => bells.fmChime(time, frequency, velocity)

const all = [
  playTubular,
  playChurch,
  playGlockenspiel,
  playMusicBox,
  playGamelan,
  playHandbell,
  playFmBell,
  playFmChime
]

/**
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @param {number} [velocity]  @velocity  0..1
 */
const playALL = (time, frequency, velocity = 1) => {
  const semitonesFromA4 = 12 * Math.log2(frequency / 440);
  const note = Math.round(semitonesFromA4) + 9

  all[note % all.length](time, frequency, velocity)
}

// Every bell once, up the scale
const now = ctx.currentTime + 0.5
const scale = [60, 62, 64, 65, 67, 69, 71, 72]
const players = [
  playTubular,
  playChurch,
  playGlockenspiel,
  playMusicBox,
  playGamelan,
  playHandbell,
  playFmBell,
  playFmChime,
]

players.forEach((play, i) => play(now + i * 0.7, 440 * 2 ** ((scale[i] - 69) / 12)))

/* @wada
{
  "keyboards": {
    "keys": {"instruments":["playALL"]}
  }
}
*/