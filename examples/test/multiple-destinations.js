/*
  Two audio contexts, so two destinations (`destination` and `destination#2`), with the other
  nodes that take sound in or out, to try the choice of devices with more than one of each:

  - each destination plays a tone of its own, quietly: the first a low one that pulses once a
    second, the second a higher one that pulses twice as fast, so that they can be told apart on
    whatever device they come out of. Choose a device on one and listen to which tone moves.
  - the microphone is an input that is muted (gain 0) on its way to the first destination, so
    that it is measured and not heard. The browser asks for it, and the rest plays without it.
  - the second context also sends a third tone into a MediaStreamAudioDestinationNode, which
    nothing hears by itself: it is a stream out, to a recorder or a peer.
  - an <audio> element plays a sample, and a MediaElementAudioSourceNode brings it into the
    first context, out of the first destination. The file is of the host that the default policy
    allows for samples, and the element asks for it with CORS: else the browser mutes what it takes in.
*/
const first = new AudioContext()
const second = new AudioContext()

function voice(ctx, frequency, type, rate, to) {
  const tone = new OscillatorNode(ctx, { type, frequency })
  const pulse = new GainNode(ctx, { gain: 0.1 })
  const beat = new OscillatorNode(ctx, { frequency: rate })
  const depth = new GainNode(ctx, { gain: 0.1 })
  tone.connect(pulse).connect(to)
  beat.connect(depth).connect(pulse.gain)
  tone.start()
  beat.start()
}

voice(first, 220, 'sine', 1, first.destination)
voice(second, 440, 'triangle', 2, second.destination)

// a stream out of the second context
const streamOut = new MediaStreamAudioDestinationNode(second)
voice(second, 660, 'sine', 3, streamOut)

// an element that plays a file, taken into the first context. A MediaStream as its source would
// be silent in Chrome: it does not route those into the graph.
const player = new Audio()
player.crossOrigin = 'anonymous'
player.loop = true
player.src = 'https://cdn.freesound.org/previews/73/73617_157342-lq.mp3'
player.play().catch(() => {})
const fromElement = new MediaElementAudioSourceNode(first, { mediaElement: player })
const quieter = new GainNode(first, { gain: 0.3 })
fromElement.connect(quieter).connect(first.destination)

// the microphone, muted: it is only there to be seen and measured. The nodes are kept in the scope
// of the file: one that nothing refers to may be collected, and its values are not shown any more.
let stream, microphone, listen, mute
try {
  // the raw signal: with the voice processing that `audio: true` brings, a virtual input such as
  // BlackHole can stall the request for good
  stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  })
  microphone = new MediaStreamAudioSourceNode(first, { mediaStream: stream })
  listen = new AnalyserNode(first, { fftSize: 2048 })
  mute = new GainNode(first, { gain: 0 })
  microphone.connect(listen).connect(mute).connect(first.destination)
} catch (error) {
  console.warn(`no audio input: ${error.message}`)
}
