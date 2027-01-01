/*
  A Jig (https://github.com/danja/jig-spec) is a plugin that is a URL. These three are from Jig Essentials
  (https://strandz.it/jig-essentials/): a generator of melodies, JigMelGen, which sends MIDI; an instrument,
  JigString, plucked and bowed strings; and an effect, JigDelay. `loadJig` reads the profile at the URL, checks
  the files against the digests in it, and gives the plugin as a node. Its parameters are real AudioParams:
  connect to them, as the sweep below does. A node shows as a module: click on it to open its panel; Save there
  writes its state in the call that makes it.

  The security policy has to allow https://strandz.it/jig-essentials/ (the app asks when the code is run).
*/

import { loadJig } from 'https://cdn.jsdelivr.net/npm/@wada-wada/plugins/index.min.js'

const ctx = new AudioContext()

// a time in beats follows `tempo`, and so does the melody
const tempo = 100
const melody = await loadJig(ctx, 'https://strandz.it/jig-essentials/plugins/jigmelgen/', { tempo })
const strings = await loadJig(ctx, 'https://strandz.it/jig-essentials/plugins/jigstring/')
const delay = await loadJig(ctx, 'https://strandz.it/jig-essentials/plugins/jigdelay/', { tempo })

// What the melody generator plays is MIDI, which Web Audio has no cable for: this sends it to the strings.
melody.connectMidi(strings)

const master = new GainNode(ctx, { gain: 0.8 })
strings.connect(delay)
delay.connect(master)
master.connect(ctx.destination)

// A value is set as that of any AudioParam; a choice is a whole number (Excitation: 0 pluck, 1 bow, 2 hammer)
melody.parameters.get('key').value = 9 // A
melody.parameters.get('scale').value = 1 // minor
strings.parameters.get('body').value = 1
delay.parameters.get('mix').value = 40
delay.parameters.get('mode').value = 1 // ping-pong

// The feedback is swept by an LFO: 35 ± 20 %
const sweep = new OscillatorNode(ctx, { frequency: 0.1 })
const depth = new GainNode(ctx, { gain: 20 })
sweep.connect(depth)
depth.connect(delay.parameters.get('feedback'))
sweep.start()

/**
 * A string, plucked at `time`, for the keyboard: the melody does not need it. It rings until it is released, and the damping of the plugin then stops it.
 *
 * @instrument
 * @param {number} time  @time
 * @param {number} note  @midi
 * @param {number} [velocity]  @velocity  0..1
 * @returns {{ release(time: number): void }}
 */
const playString = (time, note, velocity = 0.7) => strings.note(time, note, velocity)

/* @wada
{
  "keyboards": {
    "keys": {"instruments":["playString"]}
  },
  "jigs": {
    "melody": {"instruments":["monitor:monitor"]}
  },
  "monitors": {
    "monitor": {"mode":"info"}
  }
}
*/
