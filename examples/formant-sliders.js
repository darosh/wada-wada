// Adapted from https://github.com/AppGeo/web-audio-examples/blob/master/formant.html
// Vowel formants
// A buzzy sawtooth "voice" through five bandpass filters, jumping to a random vowel every 250 ms,
// and to a random note of a minor pentatonic scale. The slider `root` sets its lowest note.
// Each voice has its own panner, and the slider `width` widens them from the middle to the sides.

// Data sources, as cited there:
//   Formant frequencies: Hillenbrand, Getty, Clark and Wheeler (1994),
//     "Acoustic characteristics of American English Vowels", Journal of the
//     Acoustical Society of America; Table V
//   Formant amplitudes: Peterson and Barney (1952), "Control Methods Used in
//     a Study of the Vowels", Journal of the Acoustical Society of America;
//     Table II; dB converted to gain with Math.pow(10, dB / 20)

const ctx = new AudioContext()

// f: filter frequencies in Hz, a: filter gains
// prettier-ignore
const vowels = [
  { ipa: "i", f: [138, 342, 2322, 3000, 3657], a: [0.63, 0.63, 0.06, 0.04, 0.04] }, // beat
  { ipa: "ɪ", f: [135, 427, 2034, 2684, 3618], a: [0.71, 0.71, 0.07, 0.04, 0.04] }, // bit
  { ipa: "e", f: [129, 476, 2089, 2691, 3649], a: [0.79, 0.79, 0.1, 0.06, 0.06] }, // bait
  { ipa: "ɛ", f: [127, 580, 1799, 2605, 3677], a: [0.79, 0.79, 0.14, 0.06, 0.06] }, // bet
  { ipa: "æ", f: [123, 588, 1952, 2601, 3624], a: [0.89, 0.89, 0.25, 0.08, 0.08] }, // bat
  { ipa: "ɑ", f: [123, 768, 1333, 2522, 3687], a: [0.89, 0.89, 0.56, 0.04, 0.04] }, // par
  { ipa: "ɔ", f: [121, 652, 997, 2538, 3486], a: [1, 1, 0.45, 0.02, 0.02] }, // bot
  { ipa: "o", f: [129, 497, 910, 2459, 3384], a: [0.89, 0.89, 0.32, 0.02, 0.02] }, // boat
  { ipa: "u", f: [143, 378, 997, 2343, 3357], a: [0.71, 0.71, 0.11, 0.01, 0.01] }, // boot
  { ipa: "ʊ", f: [133, 469, 1122, 2434, 3400], a: [0.89, 0.89, 0.25, 0.02, 0.02] }, // put
  { ipa: "ʌ", f: [133, 623, 1200, 2550, 3557], a: [0.89, 0.89, 0.32, 0.04, 0.04] }, // but
  { ipa: "ɚ", f: [130, 474, 1379, 1710, 3334], a: [0.56, 0.56, 0.18, 0.1, 0.1] }, // bird
]

// Filter resonance, the same for every vowel
const q = [8, 10, 35, 40, 40]

const P = [1, -1, -0.5, 0, -.5]

/** @slider 24 60 1 */
const root = 40 // the lowest note, as MIDI: 40 is E2

const scale = [0, 3, 5, 7, 10] // minor pentatonic, in semitones above the root

// Voice source
const osc = new OscillatorNode(ctx, { type: 'sawtooth' })

// Vibrato: 6 Hz, 2% of the pitch
const vibrato = new OscillatorNode(ctx, { frequency: 6 })
const vibratoDepth = new GainNode(ctx)
vibrato.connect(vibratoDepth).connect(osc.frequency)

// a random note of the scale above the root, with its vibrato
const sing = () => {
  const step = scale[Math.floor(Math.random() * scale.length)]
  const hz = 440 * 2 ** ((root + step - 69) / 12)
  osc.frequency.setTargetAtTime(hz, ctx.currentTime, 0.02)
  vibratoDepth.gain.setTargetAtTime(hz * 0.02, ctx.currentTime, 0.02)
}
sing()

const lowpass = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 5000 })
const master = new GainNode(ctx, { gain: 0 })
osc.connect(lowpass)
master.connect(ctx.destination)

// One param for the width, which each voice takes by its own share: from the left to the right
const width = new ConstantSourceNode(ctx, { offset: .5 })
width.start()

// Five parallel formants: bandpass -> gain -> panner
const formants = q.map((Q, i) => {
  const filter = new BiquadFilterNode(ctx, {
    type: 'bandpass',
    frequency: vowels[0].f[i],
    Q,
  })
  const gain = new GainNode(ctx, { gain: vowels[0].a[i] })
  const pan = new StereoPannerNode(ctx)
  const share = new GainNode(ctx, { gain: P[i] })
  width.connect(share).connect(pan.pan)
  lowpass.connect(filter).connect(gain).connect(pan).connect(master)
  return { filter, gain }
})

// Random order, but every vowel plays once before any of them comes back
let current = 0
let remaining = [...vowels.keys()].slice(1) // vowel 0 is already playing

setInterval(() => {
  if (!remaining.length) remaining = [...vowels.keys()]
  // a new round must not start with the vowel that ended the last one
  const choices = remaining.filter((i) => i !== current)
  current = choices[Math.floor(Math.random() * choices.length)]
  remaining.splice(remaining.indexOf(current), 1)
  const { f, a } = vowels[current]

  sing()

  // A short glide avoids clicks
  formants.forEach(({ filter, gain }, i) => {
    filter.frequency.setTargetAtTime(f[i], ctx.currentTime, 0.02)
    gain.gain.setTargetAtTime(a[i], ctx.currentTime, 0.02)
  })
}, 250)

// Fade in
master.gain.setValueAtTime(0, ctx.currentTime)
master.gain.linearRampToValueAtTime(1.5, ctx.currentTime + 0.02)

osc.start()
vibrato.start()

/* @wada
{
  "version": 2,
  "sliders": {
    "width": {"to":"width","param":"offset","min":0,"max":1}
  },
  "tips": {
    "tip": {"text":"Param Slider","to":["slider:width"]},
    "tip2": {"text":"Variable Slider","to":["slider:root"]}
  }
}
*/
