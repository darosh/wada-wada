/*
  Audio input and recording example using MediaStreamAudioSourceNode and MediaStreamAudioDestinationNode
  Unmute the Gain node to hear the input
  Click the streamOut node for recording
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
const streamOut = new MediaStreamAudioDestinationNode(ctx)

const source = input.connect(scope)
source.connect(streamOut)
source.connect(mute).connect(ctx.destination)

/* @wada
{
  "analysers": {
    "scope": {"mode":"spectrum"}
  }
}
*/
