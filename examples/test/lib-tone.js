// A library that makes many nodes, for tests: Tone.js from a CDN, a plucked string of four notes.

// not an ES module: it has no exports, and sets the global `Tone`
import 'https://cdnjs.cloudflare.com/ajax/libs/tone/15.5.79/Tone.min.js'

const plucky = new Tone.PluckSynth({
  release: 850,
  attackNoise: 0.5,
  resonance: 0.97,
}).toDestination()

plucky.triggerAttack('C4', '+0.5')
plucky.triggerAttack('E4', '+1')
plucky.triggerAttack('G4', '+1.5')
plucky.triggerAttack('C5', '+2')
