// Tone.js usage example

// not an ES module: it has no exports, and sets the global `Tone`
import 'https://cdnjs.cloudflare.com/ajax/libs/tone/15.5.79/Tone.min.js'

/*
  In the graph, ConstantSourceNode#1 -> GainNode#1 is not part of the synth: it is
  the tempo of Tone's transport (Transport.bpm), in ticks per second
  (120 bpm * 192 ticks per beat / 60 = 384). It makes no sound.
*/

const plucky = new Tone.PluckSynth({
  release: 850,
  attackNoise: 0.5,
  resonance: 0.975,
}).toDestination()

plucky.triggerAttack('C4', '+0.5')
plucky.triggerAttack('E4', '+1')
plucky.triggerAttack('G4', '+1.5')
plucky.triggerAttack('C5', '+2')
