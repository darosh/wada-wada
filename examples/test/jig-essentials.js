/*
  All 43 plugins of Jig Essentials (https://strandz.it/jig-essentials/), loaded from their URLs and played as one
  small track in A minor: a drum kit and a break, a bass, chords, a pad, a plucked arpeggio, and a flute melody that
  is tuned and harmonised, with a marimba doubling it. Nothing in it is a sample or a note written here: the beat,
  the chords, the bass and the melody are written by generators, as MIDI.

  MIDI is not a Web Audio connection, so it goes by `a.connectMidi(b)`; the graph shows each as a cable between the
  square ports of the two. The bass and the melody follow the chords because the chords are sent to them as MIDI.
  Sound goes through the buses below to the master chain. A kick drum from the kit is the key of the ducker that
  makes room for the chords, so the track pumps.

  The security policy has to allow https://strandz.it/jig-essentials/ (the app asks when the code is run). Loading
  43 plugins takes a while, and so does the first second of sound.
*/

import { loadJig, preloadJig } from 'https://darosh.github.io/wada-wada/plugins.min.js'

const ctx = new AudioContext()
const tempo = 96
const opts = { tempo }

// The place of a plugin, by its name.
const plugins = 'https://strandz.it/jig-essentials/plugins/'
const url = (name) => `${plugins}jig${name}/`

// They are all fetched at once, and not one after the other as the loadJig below ask for them.
preloadJig(['arp', 'bass', 'bassgen', 'beatgen', 'chop', 'chordgen', 'comp', 'delay', 'denoise', 'distort', 'drum', 'duck', 'eq', 'filter', 'gate', 'glue', 'gm', 'harmony', 'ir', 'keys', 'limit', 'loop', 'melgen', 'meter', 'mod', 'perc', 'pitch', 'pmix', 'sampler', 'skream', 'spect', 'stereo', 'string', 'synth', 'tapestop', 'tilt', 'trans', 'tune', 'tuner', 'util', 'verb', 'voc', 'wind'].map(url))

// A value is set as that of any AudioParam; a choice is a whole number, and the units are those of the plugin.
const set = (node, values) => {
  for (const [name, value] of Object.entries(values)) node.parameters.get(name).value = value
}

// ---- generators: they play no sound, they send MIDI --------------------------------------------------------
const chordgen = await loadJig(ctx, url('chordgen'), opts)
const bassgen = await loadJig(ctx, url('bassgen'), opts)
const melgen = await loadJig(ctx, url('melgen'), opts)
const beatgen = await loadJig(ctx, url('beatgen'), opts)
const arp = await loadJig(ctx, url('arp'), opts)

// ---- instruments -------------------------------------------------------------------------------------------
const drum = await loadJig(ctx, url('drum'), opts)
const chop = await loadJig(ctx, url('chop'), opts)
const synth = await loadJig(ctx, url('synth'), opts)
const sampler = await loadJig(ctx, url('sampler'), opts)
const keys = await loadJig(ctx, url('keys'), opts)
const gm = await loadJig(ctx, url('gm'), opts)
const string = await loadJig(ctx, url('string'), opts)
const wind = await loadJig(ctx, url('wind'), opts)
const perc = await loadJig(ctx, url('perc'), opts)

// ---- effects -----------------------------------------------------------------------------------------------
const trans = await loadJig(ctx, url('trans'), opts)
const distort = await loadJig(ctx, url('distort'), opts)
const gate = await loadJig(ctx, url('gate'), opts)
const skream = await loadJig(ctx, url('skream'), opts)
const bass = await loadJig(ctx, url('bass'), opts)
const comp = await loadJig(ctx, url('comp'), opts)
const mod = await loadJig(ctx, url('mod'), opts)
const ir = await loadJig(ctx, url('ir'), opts)
const pmix = await loadJig(ctx, url('pmix'), opts)
const pitch = await loadJig(ctx, url('pitch'), opts)
const filter = await loadJig(ctx, url('filter'), opts)
const denoise = await loadJig(ctx, url('denoise'), opts)
const voc = await loadJig(ctx, url('voc'), opts)
const tune = await loadJig(ctx, url('tune'), opts)
const harmony = await loadJig(ctx, url('harmony'), opts)
const loop = await loadJig(ctx, url('loop'), opts)
const delay = await loadJig(ctx, url('delay'), opts)
const verb = await loadJig(ctx, url('verb'), opts)
const duck = await loadJig(ctx, url('duck'), opts)

// ---- the master chain, and what looks at it ----------------------------------------------------------------
const eq = await loadJig(ctx, url('eq'), opts)
const glue = await loadJig(ctx, url('glue'), opts)
const tilt = await loadJig(ctx, url('tilt'), opts)
const stereo = await loadJig(ctx, url('stereo'), opts)
const tapestop = await loadJig(ctx, url('tapestop'), opts)
const limit = await loadJig(ctx, url('limit'), opts)
const util = await loadJig(ctx, url('util'), opts)
const meter = await loadJig(ctx, url('meter'), opts)
const spect = await loadJig(ctx, url('spect'), opts)
const tuner = await loadJig(ctx, url('tuner'), opts)

// ================================================================================================================
// MIDI. The chords lead: the bass and the melody are told what they are, and the arpeggiator plays them as notes.
// ================================================================================================================
chordgen.connectMidi(keys)
chordgen.connectMidi(gm)
chordgen.connectMidi(arp)
chordgen.connectMidi(bassgen)
chordgen.connectMidi(melgen)
arp.connectMidi(string)
bassgen.connectMidi(synth)
bassgen.connectMidi(sampler) // a sine under the bass
beatgen.connectMidi(drum)
melgen.connectMidi(wind)
tune.connectMidi(perc) // the pitch that the tuner hears in the flute, played again as a marimba

set(chordgen, { key: 9, scale: 1, length: 1, complexity: 1, voice_leading: 80, spread: 1, low: 48, seed: 4 })
set(bassgen, { harmony: 0, style: 3, density: 55, octave: 1, gate: 70, swing: 15, seed: 7 })
set(melgen, { harmony: 1, key: 9, scale: 1, density: 40, repetition: 65, leap: 25, phrase: 2, low: 69, high: 88, contour: 3, answer: 1, seed: 12 })
set(beatgen, { style: 4, density: 55, variation: 35, fill: 1, swing: 25, humanise: 20, seed: 3 })
set(arp, { pattern: 2, rate: 3, octaves: 2, gate: 55, swing: 20, velocity: 0 })

// ================================================================================================================
// Sound
// ================================================================================================================
const drums = new GainNode(ctx, { gain: 0.9 })
const lows = new GainNode(ctx, { gain: 0.9 })
const chords = new GainNode(ctx, { gain: 0.7 })
const lead = new GainNode(ctx, { gain: 0.8 })
const space = new GainNode(ctx, { gain: 0.35 }) // the send to the reverb
const mix = new GainNode(ctx, { gain: 0.9 })

// Drums: the kit, shaped and warmed a little. Output 1 is the whole kit, output 2 the kick alone, which keys the ducker.
set(drum, { room: 20, drive: 3, output: -3 })
set(trans, { attack_gain: 4, sustain_gain: -2 })
set(distort, { mode: 0, drive: 8, mix: 35 }) // tape
drum.connect(trans)
trans.connect(distort)
distort.connect(drums)
drum.connect(duck, 1, 1)

// A break cut into slices and played in a new order, under the kit; a gate takes the room out from between the hits.
set(chop, { density: 40, shuffle: 35, backbeat: 1, output: -14 })
set(gate, { threshold: -38, range: 24 })
chop.connect(gate)
gate.connect(drums)

// Bass: a saw through a growl for the talk, harmonics for small speakers, and a compressor; a sine below it.
set(synth, { osc1_wave: 0, osc1_octave: -1, osc2_wave: 1, osc2_octave: -1, osc2_detune: 9, sub_level: 40, cutoff: 700, resonance: 25, filter_env: 2, amp_release: 120, output: -8 })
set(skream, { growl: 40, mix: 30, talk_length: 5, smash: 40, sub: 40, output: -4 })
set(bass, { frequency: 90, harmonics: 45, sub: 15, mix: 70 })
set(comp, { bands: 1, b1_threshold: -20, b1_ratio: 3, b1_makeup: 3 })
set(sampler, { mode: 0, root: 57, release: 120, output: -14 })
synth.connect(skream)
skream.connect(bass)
bass.connect(comp)
sampler.connect(comp)
comp.connect(lows)

// Chords: an electric piano with a chorus, a pad with a hall of its own, and a plucked arpeggio that drops out by chance.
set(keys, { instrument: 1, tone: 55, tremolo: 15, output: -6 })
set(mod, { mode: 0, depth: 40, mix: 35, sync: 1, rate_beats: 5 })
keys.connect(mod)
mod.connect(chords)
mod.connect(space)

set(gm, { reverb: 70, chorus: 50, polyphony: 1, output: -10 })
set(ir, { response: 2, mix: 40, decay: 80 })
gm.send([0xc0, 89]) // program 90, Warm Pad
gm.connect(ir)
ir.connect(chords)

set(string, { excitation: 0, body: 4, decay: 120, brightness: 60, output: -3 })
set(pmix, { probability: 65, unit: 2, fade: 120, seed: 5 })
set(pitch, { semitones: 12, mix: 25, quality: 1 })
set(filter, { type: 0, cutoff: 1800, resonance: 30, lfo_depth: 2, sync: 1, rate_beats: 7 })
string.connect(pmix)
pmix.connect(pitch)
pitch.connect(filter)
filter.connect(chords)
filter.connect(space)

// The chords give way to the kick.
set(duck, { trigger_source: 1, depth: 18, length: 60, shape: 0 })
chords.connect(duck)
duck.connect(mix)

// The melody: a flute, with its breath noise taken out, evened, tuned to the key (which also makes the notes that the
// marimba plays), given a second voice, and put in a ping-pong delay. The loop is for you: it records what passes.
set(wind, { model: 3, pressure: 55, vibrato: 30, tone: 55, noise: 15, output: -2 })
set(denoise, { reduction: 10, profile: 1 })
set(voc, { ess_on: 1, level_on: 1, presence: 2, gate_on: 0 })
set(tune, { key: 9, scale: 1, speed: 60, amount: 85, mix: 100 })
set(harmony, { mode: 1, key: 9, scale: 1, v1_level: -9, v2_on: 1, v2_level: -12, dry_level: 0 })
set(loop, { sync: 2, length: 3, monitor: 1 })
set(delay, { mode: 1, sync: 1, time_beats: 6, feedback: 40, mix: 28, high_cut: 6000 })
wind.connect(denoise)
denoise.connect(voc)
voc.connect(tune)
tune.connect(harmony)
harmony.connect(loop)
loop.connect(delay)
delay.connect(lead)
delay.connect(space)

set(perc, { object: 0, material: 0, decay: 160, mallet: 1, output: -6 })
perc.connect(lead)
perc.connect(space)

// One reverb for what is sent to it.
set(verb, { character: 2, size: 60, decay: 3.5, mix: 100, predelay: 30, high_cut: 9000 })
space.connect(verb)
verb.connect(mix)

drums.connect(mix)
lows.connect(mix)
lead.connect(mix)

// Master: a gentle shape, glued, tilted a little warm, bass in the middle, a tape stop for a break (press it in its panel),
// a limiter, and the level; the last three only look.
set(eq, { b1_on: 1, b1_type: 3, b1_freq: 30, b2_on: 1, b2_type: 1, b2_freq: 120, b2_gain: 1.5, b3_on: 1, b3_freq: 300, b3_gain: -2 })
set(glue, { threshold: -14, ratio: 0, attack: 3, release: 4, makeup: 1 })
set(tilt, { tilt: -0.5, pivot: 1000 })
set(stereo, { width: 115, bass_mono: 120 })
set(limit, { ceiling: -1, drive: 1 })
set(util, { gain: -1 })
set(meter, { target: 0 })
mix.connect(eq)
eq.connect(glue)
glue.connect(tilt)
tilt.connect(stereo)
stereo.connect(tapestop)
tapestop.connect(limit)
limit.connect(util)
util.connect(meter)
meter.connect(spect)
spect.connect(tuner)
tuner.connect(ctx.destination)

/* @wada
{
  "keyboards": {
    "play": {"instruments":["jig:keys"]}
  },
  "jigs": {
    "melgen": {"instruments":["monitor:melody"]}
  },
  "monitors": {
    "melody": {"mode":"roll"}
  }
}
*/
