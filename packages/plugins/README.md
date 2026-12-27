# @wada-wada/plugins

What a script loads that is not its own: a [Jig](../../JIG.md) with `loadJig`, and the parameters and the window of a Web Audio Module ([WAM.md](../../WAM.md)). They follow a transport (`@wada-wada/transport`), and nothing else of the runtime. In the sandbox, code imports them as `@wada-wada/plugins`.

```js
import { loadJig, preloadJig, preloadWam, wamParam } from '@wada-wada/plugins'
```

### `wamParam(node, id, options?): AudioParam`

A parameter of a Web Audio Module, as an `AudioParam`, for a node to be connected to: `lfo.connect(wamParam(tremolo.audioNode, 'speed'))`. A module's parameters are values that it is told, and not `AudioParam`s, so this is one of a node of the library, which is read `rate` times a second (default 100), and what it says is told to the module.

As for any `AudioParam`, what comes in is added to the value of the param itself, which is the value that the module's parameter had when this was made; set `.value` to say another. The sum is held to the range of the parameter, and is a whole number for a parameter that is one (`int`, `boolean`, `choice`). It is for a slow movement, a tremolo or a sweep: not for a signal that makes a sound.

### `loadJig(context, url, options?): Promise<JigNode>`

A [Jig](../../JIG.md), a web audio plugin that is a URL, as an `AudioWorkletNode` that is not yet connected. Its parameters are real `AudioParam`s (`node.parameters.get('feedback')`). `node.note(time, midi, velocity?)` plays it as an `@instrument` does and answers `{ release(time) }`. The files are checked against the digests of the profile before they run. `melody.connectMidi(strings)` sends what a plugin plays as MIDI (`jig:MidiOut`) to another (`onMidi(listener)` is the same for a function). `getState()` is `{ values, state? }`, as data that a document holds, and `{ state }` in the options starts a node from it. Options: `transport` (what it follows in time: its tempo, signature, loop and position, and whether it plays; without one it goes at `tempo`, always playing), `tempo` (bpm, default 120), `timeout` (ms, default 30000), `state`.

### `preloadJig(urls)`

Starts reading plugins at once, so that the `loadJig` calls that follow, one after the other, find them read. A plugin is read once for all the `loadJig` of a page, and its files (the processor, the module, the assets) are fetched together.

### `preloadWam(urls): Promise<unknown[]>`

Fetches the code of several Web Audio Modules at once and gives back what each exports first, the class that makes it, in the order of the URLs: `const [Reverb, Delay] = await preloadWam([a, b])`. What is fetched is kept, so a later `import()` of the same URL is not a second fetch.

### Windows

Not here: a script that only plays a plugin has no use for them. [`@wada-wada/plugins-gui`](../plugins-gui/README.md) makes the window of a node, and the app loads it when one is opened. A node gives it what it needs as `node.gui`.
