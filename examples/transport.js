/*
  Transport, and a pattern that follows it.

  Transport is a tempo, a time signature, a loop and a position in beats. What follows it (a pattern, a plugin) plays where
  the transport is, at its tempo, and only while it plays. There can be as many as you want: none is the one.

  - `@transport` above the `const` makes it a node: play and stop it there, and set the tempo by dragging the top arc. Those are
    live only: the numbers in the code are where it starts.
  - The beats of the bar are the marks below the node, the one it is at lit.
  - The infos on the side say what the events of the transport told, as they happen.
  - Run only starts the engine: the transport is started in the code below. Stop it (and more) with the lines that are commented out.
*/

import { createTransport, play } from 'https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js'

const ctx = new AudioContext()

// A beat is a quarter note. Two bars of 4/4 at 100 BPM, in a loop: beats 0 to 8
/** @transport */
const transport = createTransport(ctx, { bpm: 100, signature: [4, 4], loop: { from: 0, to: 8 } })

const bus = new GainNode(ctx, { gain: 0.3 })
bus.connect(ctx.destination)

/**
 * A short blip at a note.
 *
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @returns {void}
 */
const blip = (time, frequency) => {
  const osc = new OscillatorNode(ctx, { frequency, type: 'triangle' })
  const env = new GainNode(ctx, { gain: 0 })
  osc.connect(env).connect(bus)
  env.gain.setValueAtTime(0.8, time)
  env.gain.exponentialRampToValueAtTime(0.001, time + 0.3)
  osc.start(time)
  osc.stop(time + 0.4)
}

// A pattern on a transport plays in the bars of it, while it plays: `play` does not start it, and one cycle is a bar
play('c4 e4 g4 e4 c4 e4 g4 c5', blip, { transport })

// What the transport tells, and when. `time` is on the clock of the context, a little ahead for a beat or a bar
transport.on('play', (event) => {
  /** @info play */
  console.info(`play from beat ${event.beat}`)
})
transport.on('stop', (event) => {
  /** @info stop */
  console.info(`stop at beat ${event.beat}`)
})
// a seek is also what the lap of a loop is: to its start
transport.on('seek', (event) => {
  /** @info seek */
  console.info(`seek to beat ${event.beat}`)
})
transport.on('tempo', (event) => {
  /** @info tempo */
  console.info(`${transport.bpm} at beat ${event.beat}`)
})
transport.on('bar', (event) => {
  /** @info bar */
  console.info(`bar ${event.bar}`)
})
transport.on('beat', (event) => {
  /** @info beat */
  console.info(`beat ${event.beat}`)
})

// Start it from here, from the start of the loop
transport.play()

/*
  Things that it can do. Take a `//` off a line, and run again
  transport.play({ from: 4 }) // from beat 4 (the middle of the loop), as playing is
  transport.play({ at: ctx.currentTime + 4 }) // at a time of the context: it waits
  setTimeout(() => transport.stop(), 8000) // it stays where it is. Play goes on from there
  setTimeout(() => transport.stop({ rewind: true }), 8000) // and back to the start of the loop
  setTimeout(() => transport.seek(2), 5000) // to a beat, while it plays, or while it is stopped
  setTimeout(() => (transport.bpm = 140), 5000) // a new tempo, from where the beat is: it does not jump
  transport.signature = { beatsPerBar: 3, beatUnit: 4 } // 3/4: a bar, and a cycle of the pattern, is three beats
  transport.loop = null // no loop: it goes on past beat 8. `{ from: 0, to: 4 }` is a shorter one
  const other = createTransport(ctx, { bpm: 60 }) // another transport, with its own tempo
  other.startWith(transport, { quantize: 'bar' }) // starts when this one reaches its next bar
  transport.subscribe((state) => console.log(state)) // the whole state, now and at each change
  setTimeout(() => transport.dispose(), 20000) // done with it: stops, and lets go of what listens
*/

/* @wada
{
  "tips": {
    "tip": {"text":"Transport","to":["transport:transport"]},
    "tip2": {"text":"Clip","to":["clip:#1"]}
  }
}
*/
