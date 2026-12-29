/*
  Audio input: the microphone (or whatever input the browser picks) into an AnalyserNode, then
  a GainNode at 0 into the destination. The gain is 0 on purpose: the analyser reads the input
  and nothing is heard, so there is no feedback from the speakers into the microphone. Raise
  `mute.gain` to hear the input.

  A MediaStreamAudioSourceNode needs a MediaStream, which only `getUserMedia` gives, and it
  asks the user. So the node is not made from the graph alone: the stream is a value of the
  document, not a node, and the node exists only after the `await`.

  Open question this example is for: the sandbox iframe has `allow = 'autoplay; speaker-selection'`
  and no `microphone`, so a browser may refuse it here (see the message below).
*/
const ctx = new AudioContext()

let stream
try {
  stream = await navigator.mediaDevices.getUserMedia({
    // a voice filter would change what the analyser sees: ask for the raw signal
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  })
} catch (error) {
  throw new Error(`no audio input: ${error.message}`)
}

const input = new MediaStreamAudioSourceNode(ctx, { mediaStream: stream })
const scope = new AnalyserNode(ctx, { fftSize: 2048 })
const mute = new GainNode(ctx, { gain: 0 })

input.connect(scope).connect(mute).connect(ctx.destination)
