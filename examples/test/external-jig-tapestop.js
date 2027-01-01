/*
  Tape stop on a transport: a check to listen to. There are two transports. `groove` plays all the time and the drums of JigBeatGen
  follow it, so there is always something to hear. `transport` is the one that is stopped and played, and JigTapeStop, set to its
  Transport trigger, follows it: it is on the sound of the kit, and when `transport` stops the tape winds down (Stop time), when it plays
  again the tape spins up (Start time) and the drums are back, in time, as they never stopped.

  Every bar of `transport` the script says what it does. After 4 bars it stops, 3 seconds later it plays again, and after 4 bars of
  that it stops again, for good:

    bar 1..4   the drums are heard
    stop       the tape winds down, over 1.2 seconds, and is silent
    +3 s       play: the tape spins up over 0.4 seconds, and the drums are in

  What to hear:
    - the slowdown is smooth, with no click at the stop and none at the start;
    - the drums are on the beat as they come back, as they did not stop (they are of `groove`);
    - the second stop sounds as the first one.
  Change `stop_time`, `start_time` and `curve` while it plays to hear what they do.
*/

import { createTransport } from 'https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js'
import { loadJig, preloadJig } from 'https://cdn.jsdelivr.net/npm/@wada-wada/plugins/index.min.js'

const ctx = new AudioContext()

/** @transport */
const groove = createTransport(ctx, { bpm: 110, signature: [4, 4] })
/** @transport */
const transport = createTransport(ctx, { bpm: 110, signature: [4, 4] })

const base = 'https://strandz.it/jig-essentials/plugins/'
const url = (name) => `${base}${name}/`
preloadJig(['jigbeatgen', 'jigdrum', 'jigtapestop'].map(url))
const beat = await loadJig(ctx, url('jigbeatgen'), { transport: groove })
const kit = await loadJig(ctx, url('jigdrum'))
const tape = await loadJig(ctx, url('jigtapestop'), { transport })

beat.connectMidi(kit)
kit.connect(tape)
tape.connect(ctx.destination)

tape.parameters.get('trigger_source').value = 2 // Transport
tape.parameters.get('stop_time').value = 4000 // ms
tape.parameters.get('start_time').value = 2000 // ms
// tape.parameters.get('curve').value = 3      drops early and lingers

const note = (text) => console.log(`${ctx.currentTime.toFixed(2)} s  ${text}`)
transport.on('play', (e) => note(`play from beat ${e.beat}`))
transport.on('stop', (e) => note(`stop at beat ${e.beat}: the tape winds down`))

let stops = 0
transport.on('bar', (e) => {
  note(`bar ${e.bar}`)
  // the start of the fifth bar, after four: stop, and the first time play again in 3 seconds
  if (e.bar % 5 === 0) {
    if (++stops === 1) setTimeout(() => transport.play({ at: ctx.currentTime }), 3000)
    transport.stop({ rewind: true })
  }
})

groove.play()
transport.play()
