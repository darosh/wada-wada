# @wada-wada/runtime

The library that user code imports, for patterns, clocks and instruments. It uses [undertone](https://github.com/liminal-hq/undertone) 0.3.0 for mini-notation and pattern math, and does the scheduling itself. It has no DOM dependency: a clock needs only an object with `currentTime`, such as an `AudioContext`. See `doc/concept/patterns.md` and `doc/concept/instruments.md`.

In wada-wada, code imports it as `@wada-wada/runtime`, and the sandbox resolves that. See the README of `@wada-wada/sandbox` for what a project needs to do for this.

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

### `wamParam(node, id, options?): AudioParam`

A parameter of a Web Audio Module, as an `AudioParam`, for a node to be connected to: `lfo.connect(wamParam(tremolo.audioNode, 'speed'))`. A module's parameters are values that it is told, and not `AudioParam`s, so this is one of a node of the library, which is read `rate` times a second (default 100), and what it says is told to the module.

As for any `AudioParam`, what comes in is added to the value of the param itself, which is the value that the module's parameter had when this was made; set `.value` to say another. The sum is held to the range of the parameter, and is a whole number for a parameter that is one (`int`, `boolean`, `choice`). It is for a slow movement, a tremolo or a sweep: not for a signal that makes a sound.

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

### `Clip`

`state` is `"stopped"`, `"queued"`, `"playing"` or `"stopping"`. `start({ quantize? })`, `stop({ quantize? })`, `dispose()`. A clip starts from the first cycle of its pattern.

### Roles

`argumentsFor(roles, time, note)`, `rolesOf(fn)`, `midiToHz`, `paramNames`, from `@wada-wada/runtime/roles`, which has no dependencies.

## Tests

`vp run @wada-wada/runtime#test`. They run in Node with a clock that is moved by hand: exact event times, a tempo change, quantized starts and stops, a late timer.
