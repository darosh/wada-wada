# @wada-wada/sandbox

Runs user code in an isolated iframe and reports the audio graph it builds, along with what changes while it plays. The code is instrumented with `@wada-wada/trace`, the Web Audio API inside the iframe is patched to observe it, and the result comes back as a `@wada-wada/graph` graph. A content security policy keeps the code from making requests. Browser only. The iframe has no origin of its own, except while an output device is chosen: see [Output device](#output-device).

## Usage

The input is a document: JavaScript, optionally with more files in `/// name` sections, which `audioWorklet.addModule("name")` can load.

```ts
import { createSandbox, scopeId } from '@wada-wada/sandbox'

const source = `
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx);
osc.connect(ctx.destination);
osc.start();
`

button.onclick = async () => {
  // call from a click, so that audio is allowed to start
  const sandbox = createSandbox(source, { timeout: 5000 })
  const { graph, version, errors } = await sandbox.run()

  const target = { node: 'osc', output: 0 }
  const live = await sandbox.live([target])
  live.nodes.osc // parameters, settings and signal level
  live.scopes[scopeId(target)] // waveform and spectrum

  sandbox.dispose()
}
```

### `createSandbox(document, options?): Sandbox`

Adds an invisible iframe to the page. One sandbox is one run of one document. Throws a `SyntaxError` right away when `index.js` can't be parsed.

`options.timeout` is how long to wait for an answer, in ms (default 5000). Code that never answers, such as an endless loop, ends the sandbox and rejects the pending calls.

`options.libraryTweaks` (default `true`) handles code that builds its graph inside a library:

- Nodes made at different places in a library stay separate, even when one line of your code made them all.
- Tone.js, when imported as the global `Tone`, gets a plain `AudioContext` instead of its polyfilled one. Its nodes are named after its objects (`plucky/lfcf/input/filter`, with `group` on the node), and the nodes made for each note are one template of the object.

Nodes of an `OfflineAudioContext` are never reported.

### Output device

`options.sink` is the name of the output device for the contexts that the code makes, as the browser shows it in `enumerateDevices()` (`''`, the default, when missing). `setSink(device)` moves the contexts that already play, with `AudioContext.setSinkId`.

**This lowers the security of the sandbox.** A browser lets only a page with a real origin use an output device. The iframe has none (`sandbox="allow-scripts"`), so a sandbox made with a `sink` is made with `allow-same-origin` too, and its code can reach what the page can: its storage and its DOM. The page that uses it should ask the user first, and name its host. Because the attribute cannot change after the iframe exists, going from the default device to another, or back, needs a new sandbox: `setSink` only moves between devices. The names are read in the iframe, so the origin needs the microphone permission, which the page asks for.

The destination of a context reports the name of its device as `output.device` of its node in `live()`, and whether the browser can choose one as `output.sinkable`.

| Method                             | Result                         |                                                                                               |
| ---------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------- |
| `run()`                            | `Promise<Snapshot>`            | Resolves when the top level of the code has finished.                                         |
| `snapshot()`                       | `Promise<Snapshot>`            | The graph as it is now.                                                                       |
| `live(targets?)`                   | `Promise<Live>`                | What changes while playing, cheap enough to ask many times a second.                          |
| `setParam(node, param, value)`     | `Promise<void>`                | Ramps a parameter of the newest instance. The document is unchanged.                          |
| `setProp(node, prop, value, keep)` | `Promise<string \| undefined>` | Sets a property of the newest instance, or only tries it without `keep`. Resolves to why not. |
| `update(document)`                 | `Update \| undefined`          | Takes over an edited document without running it. See below.                                  |
| `preview(start, value)`            | `Promise<void>`                | Another value for the number at that place of the document.                                   |
| `instruments`                      | `Instrument[]`                 | The functions of the document declared with `@instrument`, see below.                         |
| `clip(id, action)`                 | `Promise<void>`                | Starts or stops a clip from `live().clips`, on the next cycle of its clock.                   |
| `play(name, note?)`                | `Promise<number \| undefined>` | Plays an instrument now. Resolves to the voice of a note that lasts until released.           |
| `release(voice)`                   | `Promise<void>`                | Lets go of a voice.                                                                           |
| `setSink(device)`                  | `Promise<string \| undefined>` | Plays on the output device of this name, `''` for the default. Resolves to why not.           |
| `resume()`                         | `Promise<void>`                | Starts audio. Call it from a click or key press.                                              |
| `dispose()`                        | `void`                         | Removes the iframe and rejects pending calls.                                                 |

Some browsers start audio only from a tap inside the iframe (Safari with "Stop Media with
Sound", iPad). Then `live()` reports `blocked`, and the iframe shows itself in the middle of
the page, invisible, over a "Tap to enable sound" button of the page until it is tapped. Style
that button by its class, `wada-unlock`.

A new iframe would need a new tap, so `dispose()` of a sandbox that asked for one stops its
run and keeps the iframe for the next sandbox (`keep` asks for that always). The run is
cleared: timers, clips and media are stopped, its contexts closed, its graph forgotten, and
libraries from a CDN are loaded anew. What cannot be undone stays: globals and event
listeners of the code, and a promise still pending from it may act later. One kept iframe is
not used for an output device, which needs another kind.

The tap also starts eight contexts that wait for later runs, so that a browser which lets no
new one start does not ask again at once.

A metadata block at the end of the document is ignored.

After an edit that only changed numbers or the metadata block, `update` keeps the run going and returns `{ graph, heard }`, the graph with source links into the new text. It returns `undefined` when anything else differs: then make a new sandbox and run it.

Numbers inside functions are read by the running code from then on, so a drum voice sounds different from its next hit. `heard` resolves to `false` when a changed number is outside functions, or has been read exactly once: it will likely not be read again. `preview` does the same for one number without changing the document, for a value that is still being dragged.

### Instruments

A function with `@instrument` in its JSDoc (see `doc/concept/instruments.md`) can be played:

```ts
const voice = await sandbox.play('playPiano', { note: 60, velocity: 0.8 })
// … later
if (voice !== undefined) await sandbox.release(voice)
```

`note` is a MIDI number, converted to Hz for a parameter with the role `@hz`. The `@time` parameter is a moment 20 ms ahead on the clock of the newest audio context. Parameters without a role are left out. A one-shot (no `release` returned) resolves to `undefined`. A throw in the instrument ends up in `errors`. An unknown name rejects. An instrument is known once its declaration has run.

### Patterns

Code can import libraries by name (`@wada-wada/runtime`, `@wada-wada/plugins`, `@wada-wada/transport`): the sandbox sends the source of those that the code mentions, and of what they need, into the iframe, which makes a module of each and points the imports at it. Clips made with `play()` (see `packages/runtime`) are in `live().clips` as `{ id, name, state }`, and `clip(id, "start" | "stop")` launches them. Nodes made by instruments that a pattern plays are one template per source line, as for timers.

**Which libraries there are is not the sandbox's to say.** `createSandbox(code, { libraries })` takes a map of names to `{ source(), needs?, gui? }` (`library-registry.ts`), so the app can add one, or replace one with its own build (a faster one in development, one that it has already loaded), and the code does not change. The defaults are those of this repository, the virtual modules `virtual:wada-lib/<name>` made by the plugin in `vite.runtime.ts` at the root of the repository. **A project that uses the sandbox adds `runtimeBundle()` to its Vite config**, for the app, its tests and its build. Without it the sandbox does not load.

A library with `gui: true` makes windows for nodes (`@wada-wada/plugins-gui`). It is loaded in the frame whenever a window is opened, even if the code imports none of it, and says how, as it loads: `__w.guiHandler({ window(node, host), info(node) })`. The frame asks each handler, in turn, for the window of a node and for what it says of itself. The sandbox itself knows nothing of Jigs or Web Audio Modules, but for finding the parameters of a module that has them.

### Outputs

A `Snapshot` for the document above, shortened:

```ts
{
  graph: { nodes: [/* osc, destination */], edges: [/* osc>destination */] },
  version: 4, // changes when the graph would
  contexts: [{ state: "running", time: 0 }],
  levels: [0], // peak reaching each destination, nothing has played yet
  errors: [], // runtime errors and blocked requests, as text
}
```

A moment later, `live.nodes.osc` is:

```ts
{
  created: 1,
  started: 1,
  ended: 0,
  params: { frequency: { value: 440, default: 440 }, detune: { value: 0, default: 0 } },
  settings: { type: "sine" },
  signal: { peak: 0.999, value: 0.378 }, // rounded here, depends on the moment
}
```

A `Live` has the same `version`, `contexts`, `levels` and `errors`, plus:

- `nodes`: `NodeLive` by node id
- `scopes`: `ScopeData` by `scopeId(target)`

Targets are looked up in the last graph from `run()` or `snapshot()`. Each `live` call closes the scopes it does not ask for. When `version` changes, take a new snapshot:

```ts
let { graph, version } = await sandbox.run()
while (playing) {
  const live = await sandbox.live(targets)
  if (live.version !== version) {
    ;({ graph, version } = await sandbox.snapshot())
    continue
  }
  draw(graph, live)
  await new Promise((r) => setTimeout(r, 70))
}
```

### `scopeId(target): string`

```ts
scopeId({ node: 'osc', output: 0 }) // "osc|0"
```

### Types

`Sandbox`, `SandboxOptions`, `Snapshot`, `Live`, `ScopeTarget`

## Tests

The browser tests run the documents of `examples/test/`, which are written for them and do not change with the other examples: a test that needs another feature gets a fixture of its own. `fixture(name)` in `tests/fixtures.ts` is the source of `<name>.js`. The web app tests load them from its menu, where they are `test/<name>` in development.
