/*
  Sources in space, for the top-down view of a PannerNode (in the menu as `test/panner` in
  development). Drag the dot of each on its map to move it around the listener, who is in the
  middle and faces up. Left and right is `positionX`, up is in front, which is negative `positionZ`.
  It plays, quietly: use headphones, the HRTF ones are made for them.
*/
const ctx = new AudioContext()

const master = new GainNode(ctx, { gain: 0.2 })
master.connect(ctx.destination)

// each voice is a tone that pulses at its own speed, so that they can be told apart
const left = new PannerNode(ctx, { positionX: -4, positionZ: 0, panningModel: 'HRTF' })
const leftTone = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 220 })
const leftPulse = new GainNode(ctx, { gain: 0.5 })
leftTone.connect(leftPulse).connect(left).connect(master)
leftTone.start()

const right = new PannerNode(ctx, { positionX: 4, positionZ: 0, panningModel: 'HRTF' })
const rightTone = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 330 })
const rightPulse = new GainNode(ctx, { gain: 0.5 })
rightTone.connect(rightPulse).connect(right).connect(master)
rightTone.start()

const front = new PannerNode(ctx, { positionX: 0, positionZ: -4, panningModel: 'HRTF' })
const frontTone = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 440 })
const frontPulse = new GainNode(ctx, { gain: 0.5 })
frontTone.connect(frontPulse).connect(front).connect(master)
frontTone.start()

// behind, with the simple model: it only pans, it cannot tell front from back
const behind = new PannerNode(ctx, { positionX: 0, positionZ: 3, panningModel: 'equalpower' })
const behindTone = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 550 })
const behindPulse = new GainNode(ctx, { gain: 0.5 })
behindTone.connect(behindPulse).connect(behind).connect(master)
behindTone.start()

// the pulses
for (const [pulse, rate] of [
  [leftPulse, 1.5],
  [rightPulse, 2],
  [frontPulse, 2.5],
  [behindPulse, 3],
]) {
  const beat = new OscillatorNode(ctx, { frequency: rate })
  const depth = new GainNode(ctx, { gain: 0.5 })
  beat.connect(depth).connect(pulse.gain)
  beat.start()
}
