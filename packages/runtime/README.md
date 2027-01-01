# @wada-wada/runtime

The library that user code imports, for patterns, clocks and instruments. It uses [undertone](https://github.com/liminal-hq/undertone) 0.3.0 for mini-notation and pattern math, and does the scheduling itself. A clock needs only an object with `currentTime`, such as an `AudioContext`; the recorder needs Web Audio worklets, and the DOM for its default download. See `doc/concept/patterns.md` and `doc/concept/instruments.md`.

In wada-wada, code imports it as `@wada-wada/runtime`, and the sandbox resolves that. What a script loads that is not its own, the plugins, is in [`@wada-wada/plugins`](../plugins/README.md): both names are the one module in the sandbox, so a transport is the same one in both. See the README of `@wada-wada/sandbox` for what a project needs to do for this.

## Usage

```js
import { Clock, play } from '@wada-wada/runtime'

const ctx = new AudioContext()
const clock = new Clock(ctx, { cps: 0.5 }) // a cycle is two seconds

/** @instrument */
const playKick = (time) => {
  /* Web Audio nodes, started at `time` */
}
const playHat = (time) => {}

// a word is the name of an instrument
const drums = play('[kick <hat hat*2>]*2', { kick: playKick, hat: playHat }, { clock })

// a word is a note, for one instrument that takes one
const hold = (time, note, duration) => {
  /* … */
}
play('c3 e3 [g3 b3]', hold, { clock, autostart: false, quantize: 1 })

drums.stop() // at the next cycle
clock.cps = 0.75 // while playing
```

### `play(source, voices, options?): Clip`

Parses the pattern and starts a clip. `source` is a string, or an array of strings: voices that play at once (see [voices](#voices-as-an-array)). `voices` is a map of names to instruments, or one instrument. An event calls it with the arguments that the roles of its parameters ask for (`time`, `midi` or `hz`, `duration` as the length of the event, `velocity`), and `release(time + length)` is called on a voice that it returns.

Options: `clock`, or `ctx` (and `cps`) to use a clock shared by the context; `quantize` (whole cycles that a start or stop waits for, default 1); `autostart` (default `true`); `name`.

When `globalThis.__w.note` exists, as in wada-wada, each event is also reported to it: `(clip, { note, time, length })`, with `time` in seconds of the audio clock. The note is the note of the word, or for a map of instruments the n-th key counted up from C1 (24). It is not an argument of the instrument. Without `__w` nothing is called.

### `createTransport(ctx, options?): Transport`

A tempo, a time signature, a loop, a playing flag and a position in beats, that plugins and patterns follow, see [`@wada-wada/transport`](../transport/README.md). `play(source, voices, { transport })` plays in its bars, while it plays: the clip does not start the transport, and `clock.cps` is its tempo. There can be as many as you want.

### Mini-notation

A pattern is text. One cycle is divided between its steps; a step is a word (the name of an instrument, or a note such as `c3`, `f#4`, `bb2` for one instrument that takes a note), or a group.

| Notation    | Meaning                                                                  |
| ----------- | ------------------------------------------------------------------------ |
| `a b c`     | Sequence: the cycle is divided equally between the steps.                |
| `~`         | Rest.                                                                    |
| `[a b]`     | Subdivision: a nested sequence inside one step.                          |
| `<a b>`     | Alternation: a different child each cycle.                               |
| `a,b`       | Parallel: both play at once (chords, layers).                            |
| `a*2` `a/2` | Speed the step up / slow it down.                                        |
| `a!3`       | Replicate the step (same as writing it three times).                     |
| `a@3`       | Elongate: the step takes 3 shares of the cycle.                          |
| `a(3,8)`    | Euclidean rhythm: 3 onsets spread over 8 slots; `a(3,8,1)` rotates by 1. |

These are of [undertone](https://github.com/liminal-hq/undertone), which does the parsing. Things that are easy to get wrong:

- `a!3` is **three steps**, not one step three times as long: `"c3!4"` is four steps in the cycle, and as one bar of four it is `"[c3!4]"`.
- `[a b]*2` plays the group twice in the step; `[a b]/2` stretches it over two cycles. `[…]/4` over four bars with `!` and `<>` inside is how a long piece is written short.
- A comma is parallel at any level: `"[c3 e3], g2"`, `"c3 [e3,g3]"`.

#### Voices as an array

An array of strings is the same as one string with commas, with each voice on a line of its own in the code, which is easier to read and to change:

```js
play(['[c4 e4 g4 e4]!4', '[c2 ~ g2 ~]!4'], playSynth, { clock })
```

`name` is the voices joined with `, ` unless given. In wada-wada the sequence is a node as before, and an import of a MIDI file writes clips this way.

A map of instruments does not have to be complete while it is written: a word that is not in it, or has `null` or `undefined` for its instrument, is a rest with its time, so `play("kick snare hat", { kick: playKick, snare: null })` plays only the kick.

### `pattern(source, voices): Pattern`, `clip(pattern, options?): Clip`

The two halves of `play`, to change the pattern in between with undertone's `.fast()`, `.slow()`, `.every()`, `.rev()` and `.euclid()`.

### `new Clock(context, options?)`

`cps` (default 0.5), `lookahead` (0.1 s), `interval` (25 ms), `timer`. Properties: `cps` (settable), `cycle`, `running`. Methods: `start()` (clips start it), `stop()` (stops the clips too), `tick()` (what the timer calls).

### `recorder(context, from, options?)`

Records what the node `from` plays, in takes. A take starts and ends on exact frames of the audio clock, so a length of 8 seconds is exactly 8 seconds, and takes can overlap, each with its own name.

```js
import { recorder } from '@wada-wada/runtime'

const rec = recorder(ctx, mix) // a worklet node of its own, which hears `mix`
rec.record('bars', { at: ctx.currentTime + 0.2, seconds: 8 }) // saved when it ends
const take = rec.start('free') // until
await take.stop() // `Take.done` is the same, `rec.open` names the takes that are on, `rec.stopAll()` ends them
```

`start(name, { at?, seconds? })`: `at` is a time of the audio clock (default: now), `seconds` the length (default: until `stop()`); a length that is not more than 0 throws a `RangeError`. `start(name, { clock, cycles? })` is of a `Clock` instead: it begins on the next whole cycle, which is where a clip that is started now begins (so the first hit is in), or on `cycle`, and with `cycles` it ends after that many, at the tempo that the clock has then (`clock.timeOfCycle(n)` is the time of a cycle). It needs a clock that runs: start a clip first. `fadeIn` and `fadeOut` (seconds, default 0) bring the start up from silence and the end down to it, eased and never longer than the take; with none the take is as it was heard. In the app a take ends and is saved when the engine stops, and `Run > Recorder` switches the recorders off (no take is made, scripted or clicked) while the sound is being set. A finished take is given to a sink: `options.sink`, else `globalThis.__wadaSink` (wada-wada sets it: the app saves FLAC files of the takes), else it is downloaded as a WAV of 32 bit floats. Do not `await` a take at the top level of a script in wada-wada: the run waits for it. In the app a recorder is a node of its own, whose click starts and ends a take. On an `OfflineAudioContext` a take needs a `seconds` or `cycles` (a `RangeError` without), and its start is a frame of the context, so a render steps the context and reads `globalThis.__wadaOffline` (see `record.ts`); `Run > Offline recording` of the app does this for an unchanged script, see the README of the repository.

### `Clip`

`state` is `"stopped"`, `"queued"`, `"playing"` or `"stopping"`. `start({ quantize? })`, `stop({ quantize? })`, `dispose()`. A clip starts from the first cycle of its pattern.

### Roles

`argumentsFor(roles, time, note)`, `rolesOf(fn)`, `midiToHz`, `paramNames`, from `@wada-wada/runtime/roles`, which has no dependencies.

## Tests

`vp run @wada-wada/runtime#test`. They run in Node with a clock that is moved by hand: exact event times, a tempo change, quantized starts and stops, a late timer.
