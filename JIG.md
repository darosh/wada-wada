# Jigs

A [Jig](https://github.com/danja/jig-spec) is a web audio plugin that is a URL: the profile at the URL (Turtle) says what the plugin is made of and what its ports are, and it runs as an `AudioWorkletNode` with its signal processing in WebAssembly. Unlike a [Web Audio Module](./WAM.md), its parameters are real `AudioParam`s, so nothing like `wamParam` is needed: `lfo.connect(node.parameters.get('feedback'))`.

The example is `examples/test/external-jig.js` (Examples menu): JigString (an instrument) into JigDelay (an effect), both from [Jig Essentials](https://strandz.it/jig-essentials/), a sweep on the feedback, and a keyboard through an `@instrument`.

```js
import { loadJig } from '@wada-wada/plugins'

const strings = await loadJig(ctx, 'https://strandz.it/jig-essentials/plugins/jigstring/')
const delay = await loadJig(ctx, 'https://strandz.it/jig-essentials/plugins/jigdelay/', {
  tempo: 100,
})
strings.connect(delay).connect(ctx.destination)
delay.parameters.get('mix').value = 40
strings.note(ctx.currentTime, 60, 0.8).release(ctx.currentTime + 1)
```

## What `loadJig` does

The order is that of the host contract of the spec (loading, in `for-hosts.md`), and it stops at the first failure:

1. fetches the profile (`Accept: text/turtle`) and reads it (`jig-profile.ts` reads the subset of Turtle that profiles are written in, and refuses a blank node or a list);
2. checks `trn:requires` **before any code is fetched**: only `jig:MidiEvents`, `jig:MidiOut` and `trn:HostTransport` are given here, a plugin that needs more is refused by name;
3. fetches the processor, the module and the assets, each **checked against its `jig:integrity`** (`sha256`, `sha384`, `sha512`): nothing of a file that differs is run;
4. registers the processor (from a `blob:` URL of the checked bytes, once for a context), makes the node, sends `init` with the bytes of the module (and the `state` that `JigOptions.state` has) and waits for `ready`;
5. sends the tempo as `transport`, and sets the values of that `state`.

A plugin with no audio at all (a generator of MIDI) is made with one input, which a `ConstantSourceNode` feeds with silence: Web Audio never calls a node that nothing pulls, which is what other hosts do as well. That node is not in the graph that the app shows.

A location under the canonical IRI of the plugin is read from where the profile was fetched, so a mirror works.

## The node

- `node.parameters`: the `AudioParam`s of the processor, with the range and default that it declares. A choice (a port with scale points) is a whole number.
- `node.note(time, midi, velocity?, channel?)`: a note on at `time` (seconds of the context), answering `{ release(time) }`, as an `@instrument` does. `node.send(bytes, time?)` is any MIDI message. Both are given as a frame (`time × sampleRate`), as the protocol has it.
- `node.setTempo(bpm)`: for the plugins with a time in beats.
- `node.onMidi(listener)` and `node.connectMidi(target, { delay })`: what a plugin sends as MIDI (`jig:MidiOut`, messaging.md 1.4: packed rows, untrusted, so a row that is no MIDI message is dropped). `melody.connectMidi(strings)` plays the notes on another plugin; a function is given `{ time, bytes }`. A message is heard on the main thread after its frame has been rendered, so it is passed on `delay` seconds later (default 0.05) at an absolute time, where it is on time and does not jitter.
- `getParameterInfo`, `getParameterValues`, `setParameterValues`, `getState`, `setState` and `module`, as a Web Audio Module has them. This is what the app looks for: the node is shown as a module (the visual of a WAM, for now), with its parameters by name, choices and units, and a click opens its window. Values set from there are set on the `AudioParam`s.

## Transport

A Jig that needs `trn:HostTransport` (a generator of beats, a delay in beats, a tape stop) is told a tempo with `tempo` of its options, or follows a [transport](./packages/transport/README.md): `loadJig(ctx, url, { transport })`. There can be many transports, and each plugin follows the one that it was given. The plugin is sent the `transport` message of the spec (`playing`, `frame`, `beat`, `beatsPerFrame`, `tempo`, `timeSignature`, `loop`) when anything in it changes, and once before it plays; between the messages it counts the beats itself from the frame, so a message that comes a little late does not move a note.

```js
import { createTransport } from 'https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js'
import { loadJig } from 'https://cdn.jsdelivr.net/npm/@wada-wada/plugins/index.min.js'

/** @transport */
const groove = createTransport(ctx, { bpm: 96, signature: [4, 4], loop: { from: 0, to: 16 } })
const beat = await loadJig(ctx, 'https://strandz.it/jig-essentials/plugins/jigbeatgen/', {
  transport: groove,
})
const tape = await loadJig(ctx, 'https://strandz.it/jig-essentials/plugins/jigtapestop/', {
  transport: groove,
})
tape.parameters.get('trigger_source').value = 2 // Transport: the tape stops when `groove` does
groove.play()
```

- A plugin plays nothing while its transport is stopped, and a stopped transport stays where it was (`stop({ rewind: true })` goes to the start of the loop).
- A loop is in the message, and a plugin wraps it by itself, to the sample.
- `other.startWith(groove, { quantize: 'bar' })` starts at the next bar of `groove`: the message has the frame of the start in the future, which a plugin counts from (checked with JigBeatGen: the first note is on the start and none is before it).
- A tempo changed while it plays goes on from the beat. `bpm`, `signature`, `loop` and the position are of the transport, not of the plugin.
- With `/** @transport */` above the `const`, the app shows the transport as a node (play and stop, the tempo as an arc, the beat in its bar). Its play, stop and tempo while the code runs do not change the code. Run and Stop of the app are of the run: Stop ends it with everything in it, the transports too, and a transport does not play until the code or the node says so.
- A [Web Audio Module](./WAM.md) follows one with `followWam`, from the same package.
- An agent reads a transport in `snapshot` (`transport` of the node) and plays, stops and sets the tempo with the `act` step `transport` (see [AGENT_API.md](./AGENT_API.md)).
- Examples: `examples/transport.js`, `examples/external-jig-transport.js` (two transports, a tape stop, a delay in beats), `examples/test/external-jig-tapestop.js`.

## State

`getState()` is `{ values, state? }`: the parameters by symbol, and what the processor answers to `stateRequest` (asked for only when the profile is not `jig:stateless`, and waited for 1.5 s). The state is bytes in practice, so it is plain data for a document: an `ArrayBuffer` is `{ "$bytes": "<base64>" }` (`jig-state.ts`). A plugin is given its state only as it starts (`init`), so it is restored by `loadJig(ctx, url, { state })`, and `setState` sets the values only. **Save** in the window writes `state: { … }` in the options of the `loadJig` call (the options are made if there are none, a `state` that is there is replaced): `packages/graph/src/state-edit.ts`.

## MIDI ports in the graph

A plugin that takes MIDI has a square port `in:note`, one that sends it `out:note`, in both views. They are dragged like any cable:

- plugin to plugin is written in the code as `a.connectMidi(b)`; cutting the cable removes that line;
- keyboard, pad, MIDI input or sequence to a plugin, and a plugin to an instrument, keyboard, pad, monitor or MIDI output, live in the `@wada` block: `instruments: ["jig:<id>"]` of the sender, and `jigs: {"<id>": {"instruments": [...]}}` for a plugin as sender. The page plays them: notes to a plugin go as MIDI into the sandbox, MIDI of a plugin is played on the targets a moment before it is heard.
- sound ports and note ports do not mix.

The example `examples/test/jig-essentials.js` has all 43 plugins of Jig Essentials in one track: generators send MIDI to instruments by `connectMidi`, and sound goes through buses, a ducker keyed by the kick of the kit, and a master chain. `packages/sandbox/tests/browser/jig-essentials.test.ts` loads it from strandz.it.

## Presets

The spec has none. A preset there is what the project says of a node, its settings (the parameters, by symbol) and its state, and a host keeps them (Jiggy keeps them for a person in its own storage, and so has A and B); a plugin may have its own in its editor, which keeps them in its state. Nothing of that is a part of the profile or the messages, so this has nothing to read or write for it: saving the state is the preset.

The security policy must allow the host (`https://strandz.it/jig-essentials/`): `loadJig` with a URL in the code is found, and the app asks as it does for an `import`.

## The panel of a plugin: skin and editor

`node.module.createGui()` (the window of a module in the app opens it) makes the panel from what the profile declares, and `destroyGui` takes it down. A plugin with neither has none, and the window shows its parameters as it does for any module.

- **`jig:skin`, HTML** (`jig-skin-html.ts`, `jig-skin-css.ts`): a fragment of markup and a stylesheet, no script. It is parsed as an inert document and copied from a list of allowed elements and attributes into a shadow root; the stylesheet is parsed and rewritten from the allowed rules, inside one `@layer skin`, with the rules of the host (44 px targets, the focus ring) outside it. A skin that breaks a rule is refused whole, naming where; a binding to a port that is not there, or of the wrong kind, is left out and written to the console.
- **`jig:skin`, SVG** (`jig-skin-svg.ts`): artwork and a `skin.ttl` with the controls (`jig:RotaryControl`, `LinearControl`, `ToggleControl`, `SelectorControl`, `ReadoutControl`). The artwork is built from a list too (no `script`, `foreignObject`, `style`, `image`; no `href` or `url()` that leaves the file; foreign namespaces dropped; ids prefixed). Under every drawn control is an invisible `input`, so the keys and the focus order are the platform's.
- **`jig:ui`** (`jig-ui.ts`): the editor of the plugin, a page in a frame with `sandbox="allow-scripts"` and no more. What runs is the bytes that were checked against the digest, as `srcdoc`. The page is told the parameters by `init`, asks by `parameter` (what it is answered with is the value that was applied), and relays opaque `plugin` messages to and from the processor at a bounded rate. It has no node, no port and no context. Both the app's frame and this one are opaque, so a message cannot name an origin, which the bridge of the spec needs: a few lines run before the page and give it the origin `https://jig.host` and a `parent` that sends to the real one.

The panel is a skin and an editor, one under the other, when a plugin has both. Every file is checked against its digest first, and a skin or editor that fails leaves the rest.

## The window

One window for the module that was clicked: another module takes its place in it (it stays where it is and is not made again; the old GUI stays until the new one is there). The bar has, in this order, **Params | GUI** (for a plugin with both: each part is shown or hidden alone, and one is always shown; a module whose parts are exclusive, as a Web Audio Module with host-made parameters would be, shows them as radio buttons), **Info** (a button that is on or off: when on, the table is in the place of the GUI and of the buttons for its parts, and the window is as tall as the table; what the profile says: version, vendor, licence, roles, what it takes and makes, latency, state, address; for a Web Audio Module its descriptor) and **Save**. What is shown (the parts, Info) is the same for every module, and is kept when the window is closed. A knob keeps following the pointer when it leaves the knob and the frame. The lists are dark.

## Colours and layout

The colours are in `app.css` and nowhere else. The app reads the custom properties that a panel needs (`apps/web/src/colors.ts`) and gives them to the sandbox (`vars`), which sets them on the page of its frame; `jig-theme.ts` reads them from there (`--text` is the text, `--text-dim` the names, `--row-active` the accent, `--menu-rule` the track of a knob and the grid, `--page-bg` the wells). A page that gives none (a plugin in a page of its own) gets a dark default, and there is no option to set: to change a colour, change `app.css`.

- **The controls made from the ports** are ours and simple: they take those colours as they are.
- **An editor that the plugin brings** names its colours as variables (`--fg`, `--accent`, `--panel`, `--well`, `--line`, `--grid`, as the plugins of Jig Essentials do). When the app gave colours, a sheet that sets those variables is added after the page's own styles, so the editor tries to look as the app does; the file that was checked is not changed, and an editor that does not use the variables stays as it is. Without colours from the app nothing is added. A skin is drawn as its author made it.

The panel, from the top: the skin if there is one, then one panel of controls for the ports that no skin draws (`jig-panel.ts`): HTML in a grid of seven cells to a row, in the order of the ports. A knob is one cell (a small drawing over a native range input, dragged up and down, and a port felt by ratios turns on a log scale with no step), a box one cell, a list two. Every control has its name above it, at the same distance, and its value below (a list shows its own). One line under them says what the control under the pointer or the focus does, two lines high so that nothing moves. The editor is last because its height is its own.

## Not done

- Reset by double click, MIDI learn and the context menu on skin controls.
- Meters in skins (the spec has none either): a signal is read by an editor, over the relay.
- A drawing too small to use at a narrow width is not put away for generated controls (the window sizes to the content and the controls of the window are there).
- No `jig:ui` on the origin of the host: the frame is always opaque.
- The latency of a plugin that sends MIDI to the instruments of the page is not compensated (about the 50 ms that `connectMidi` is ahead).
- A state is not given to a plugin that is running: `setState` sets the values; the state of the processor is as it started.
- Latency (`latency` messages) is not compensated.
- Cables drawn in the editor onto a parameter of a Jig write a `wamParam` (it is a module to the app); a line `x.connect(jig.parameters.get('name'))` written in the code works, and is shown on the parameter.
- Ported from Jiggy (Apache-2.0): the skin builders. The files say so at their head.
