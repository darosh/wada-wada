# @wada-wada/transport

A transport is what a song is in time: a tempo, a time signature, a loop, a playing flag and a position in beats, tied to the time of an audio context. It is the one piece that the runtime (patterns) and the plugins (`@wada-wada/plugins`) share, so each can be taken without the other.

```js
import { createTransport } from '@wada-wada/runtime' // or from this package

const groove = createTransport(ctx, { bpm: 96, signature: [4, 4], loop: { from: 0, to: 16 } })
const bells = createTransport(ctx, { bpm: 72, signature: [3, 4] })

groove.play()
bells.startWith(groove, { quantize: 'bar' }) // starts at the next bar of `groove`: both are on the clock of the context

groove.on('bar', (e) => {
  /* e.time is in the time of the context, told a moment before */
})
groove.bpm = 110 // goes on from the beat: it does not jump
```

There can be as many as you want, and none is the one: nothing looks one up. What follows a transport is given it: `loadJig(ctx, url, { transport })`, `play(source, voices, { transport })`. A beat is a quarter note. `stop()` keeps the position (`stop({ rewind: true })` goes to the start), `seek(beat)` is a jump, and a plugin is told it.

`Transport` is an interface, so two copies of this module do not have to be one: what follows needs `state()`, `subscribe`, `on`, `beatAt` and `timeAt`.
