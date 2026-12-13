// Playing a remote file

// Samples can be fetched from https://cdn.freesound.org/previews/ and nowhere else.
// The file is decoded into an AudioBuffer, which a BufferSource plays.

const ctx = new AudioContext()

const response = await fetch('https://cdn.freesound.org/previews/73/73617_157342-lq.mp3')
const buffer = await ctx.decodeAudioData(await response.arrayBuffer())

const source = new AudioBufferSourceNode(ctx, { buffer, loop: true })
const gain = new GainNode(ctx, { gain: 0.8 })

source.connect(gain)
gain.connect(ctx.destination)
source.start()
