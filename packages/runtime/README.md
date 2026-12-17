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

Parses the pattern and starts a clip. `voices` is a map of names to instruments, or one instrument. An event calls it with the arguments that the roles of its parameters ask for (`time`, `midi` or `hz`, `duration` as the length of the event, `velocity`), and `release(time + length)` is called on a voice that it returns.

Options: `clock`, or `ctx` (and `cps`) to use a clock shared by the context; `quantize` (whole cycles that a start or stop waits for, default 1); `autostart` (default `true`); `name`.

When `globalThis.__w.note` exists, as in wada-wada, each event is also reported to it: `(clip, { note, time, length })`, with `time` in seconds of the audio clock. The note is the note of the word, or for a map of instruments the n-th key counted up from C1 (24). It is not an argument of the instrument. Without `__w` nothing is called.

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
