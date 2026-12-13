const ctx = new AudioContext()

const osc = new OscillatorNode(ctx, { frequency: 220 })
const gain = new GainNode(ctx, { gain: 0.2 })

osc.connect(gain)
gain.connect(ctx.destination)
osc.start()
