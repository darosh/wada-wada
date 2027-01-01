/*
  Transport helper and JIG plugin usage example.
  Click on JIG node opens GUI.

  Two transports. A transport is a tempo, a time signature, a loop, a playing flag and a position in beats: what plugins and
  patterns follow, so they are in time with each other. There can be as many as you want, and none is the one: what follows a
  transport is the thing that was given it, `{ transport }`.

  - the drums and the bass follow `transportGroove`: JigBeatGen and JigBassGen play nothing while it is stopped, and JigTapeStop, set to
    its Transport trigger, winds the tape down when it stops.
  - the pattern of the bell follows `transportBells`, which is slower, and starts with `transportGroove` at its next bar.
  - JigDelay, in Beat mode, takes its time from the tempo of `transportGroove`.

  Run stays what it was: the engine runs, and what is in the air (the delay, the tape) goes on after the transport stops.
*/

import { createTransport, play } from 'https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js'
import { loadJig, preloadJig } from 'https://cdn.jsdelivr.net/npm/@wada-wada/plugins/index.min.js'

const ctx = new AudioContext()

/** @transport */
const transportGroove = createTransport(ctx, { bpm: 96, signature: [4, 4], loop: { from: 0, to: 16 } })
/** @transport */
const transportBells = createTransport(ctx, { bpm: 72, signature: [3, 4] })

const base = 'https://strandz.it/jig-essentials/plugins/'
const url = (name) => `${base}${name}/`
// the plugins are fetched together, and loaded one after the other from what was fetched
preloadJig(['jigbeatgen', 'jigbassgen', 'jigdrum', 'jigsynth', 'jigdelay', 'jigtapestop'].map(url))
const beat = await loadJig(ctx, url('jigbeatgen'), { transport: transportGroove })
const bass = await loadJig(ctx, url('jigbassgen'), { transport: transportGroove })
const kit = await loadJig(ctx, url('jigdrum'))
const synth = await loadJig(ctx, url('jigsynth'))
const delay = await loadJig(ctx, url('jigdelay'), { transport: transportGroove })
const tape = await loadJig(ctx, url('jigtapestop'), { transport: transportGroove })

beat.connectMidi(kit)
bass.connectMidi(synth)
kit.connect(tape)
synth.connect(delay)
delay.connect(tape)
tape.connect(ctx.destination)

delay.parameters.get('mode').value = 2 // Beat
tape.parameters.get('trigger_source').value = 2 // Transport
tape.parameters.get('stop_time').value = 1200 // ms

// A pattern on a transport plays in its bars, while it plays: `play` does not start it
const bell = new GainNode(ctx, { gain: 0.3 })
bell.connect(ctx.destination)
/**
 * A short bell, for the pattern of `transportBells` and for the keyboard.
 *
 * @instrument
 * @param {number} time  @time
 * @returns {void}
 */
const ping = (time) => {
  const osc = new OscillatorNode(ctx, { frequency: 880, type: 'sine' })
  const env = new GainNode(ctx, { gain: 0 })
  osc.connect(env).connect(bell)
  env.gain.setValueAtTime(0.8, time)
  env.gain.exponentialRampToValueAtTime(0.001, time + 0.6)
  osc.start(time)
  osc.stop(time + 0.7)
}
play('ping ~ ping ping', { ping }, { transport: transportBells })

// The beginnings: `transportGroove` now, `transportBells` with its next bar
transportGroove.play()
transportBells.startWith(transportGroove, { quantize: 'bar' })

// What a script can read and do
transportGroove.on('bar', (e) => {
  // told a moment before the bar, in the time of the context
  if (e.bar % 8 === 0) delay.parameters.get('feedback').setValueAtTime(70, e.time)
})
transportGroove.on('stop', () => transportBells.stop())
console.log(transportGroove.positionAt(ctx.currentTime + 0.5)) // { beat, bar, beatInBar, tick }

/*
  transportGroove.stop()                  stays where it is; transportGroove.stop({ rewind: true }) goes to the start
  transportGroove.seek(32)                a jump: the plugins end the notes that they hold
  transportGroove.bpm = 110               goes on from the beat: it does not jump
*/
