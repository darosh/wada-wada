// Fixture: the bells of examples/external-tuna.js without Tuna, so that no network is needed.
// The instruments are also called at the top level, so setup and voices reach the same lines.

const ctx = new AudioContext()
const bus = new GainNode(ctx, { gain: 0.5 })
bus.connect(ctx.destination)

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

// Something to hear right away: every bell once, up the scale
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
