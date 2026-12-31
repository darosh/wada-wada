# File format

A wada-wada file is ordinary JavaScript, readable and runnable without wada-wada. wada-wada adds a few optional things on top, all of them comments:

| Part                                      | Where                 | Holds                                              |
| ----------------------------------------- | --------------------- | -------------------------------------------------- |
| [`/// name` lines](#several-files-in-one) | anywhere              | splits the file into several virtual files         |
| [`@instrument` JSDoc](#instruments)       | before a function     | marks a function that plays one note               |
| [`@tip` JSDoc](#inline-tips)              | before a statement    | a text on the graph about that statement           |
| [`/** @info */` comment](#info-nodes)     | before `console.info` | shows what that call says on the graph             |
| [`/* @wada */` blocks](#layout-blocks)    | at the very end       | where nodes sit in the views, groups and keyboards |

The app does not parse the file into a structure of its own. It runs the code in a sandbox and sees which Web Audio nodes and connections the code makes. The source is read with a JavaScript parser only to link each node to its lines, and to edit them when you change the graph. The only part read as data is the JSON in the layout blocks.

Keep the sound in the code. Nothing in a comment may change what the file sounds like, with one exception: [the routing of notes](#app-specific-routing), which is a feature of the app and not of the file.

The output device is not in the file either: it is a choice of the person at the keyboard, kept in the browser (see [the output device](#the-output-device)).

## Code

- One document is one program. It makes its own `AudioContext` and wires nodes with `connect`.
- A node of the graph is a place in the source that creates a Web Audio node, not a live instance. A line inside a loop or function is one node, except that a function called from several places while the file loads makes a node for each call, unless a timer or a note calls it too.
- Imports are described in [the next section](#imports).
- Edits from the graph change only the lines they must: a `connect`, a number, a declaration. They are refused when the code is too dynamic to change safely (see [`packages/graph`](./packages/graph/README.md)).

## The output device

By default the code plays on the default device of the system. To play on another, such as an audio interface or a virtual one (BlackHole), click the `device` of the destination node. The choice is kept in the browser, by the name of the device, and applies to every file. It is not part of the file, and a file that runs outside wada-wada plays on the default device.

- **It lowers the security of the code sandbox.** A browser lets only a page with a real origin use an output device, and the sandbox, which has none of its own, cannot. So with a device chosen the sandbox shares the origin of the app. Code in it, and the libraries it imports from URLs, can then read what the origin saves in the browser: the files and settings of the app, and anything else served from the same host. The Content Security Policy still limits what it can load and send. The app asks first, naming the host, and returns to the isolated sandbox when the default device is chosen again.
- **It needs the microphone permission once.** Browsers show no names of devices before it. The app does not record.
- **Channels.** The destination takes as many channels as the device has, and a file chooses how many it uses: `examples/multichannel-drums.js` plays 8 drums on 8 channels, to record each apart in a DAW. Set `destination.channelCount` again on the `sinkchange` event of the context, because it is not known before the device is. Ask for more than 8: with exactly 8, Chrome on macOS took the output for 7.1 surround, and only 6 channels reached BlackHole 16ch in order.
- **Browsers.** It needs `AudioContext.setSinkId`, which Chrome and Edge have. Without it the node shows no device to choose.

## Imports

The code runs in the browser as an ES module in a sandboxed `<iframe>`, so `import` is the browser's own. What it can load is limited:

| Import                                       | Works | How                                                                                  |
| -------------------------------------------- | ----- | ------------------------------------------------------------------------------------ |
| `'@wada-wada/runtime'`                       | yes   | [special case](#wada-wadaruntime): mapped by wada-wada, nothing is fetched           |
| `'https://cdnjs.cloudflare.com/ajax/libs/…'` | yes   | loaded from the CDN                                                                  |
| `'https://cdn.jsdelivr.net/npm/…'`           | yes   | loaded from the CDN, any npm package                                                 |
| any other URL                                | no    | blocked by the Content Security Policy of the iframe and listed as an error          |
| other bare names (`'tone'`)                  | no    | there is no package manager or bundler, use a CDN URL                                |
| relative paths (`'./other.js'`)              | no    | [sections](#several-files-in-one) are not importable, only usable as worklet modules |

```js
// a library that is an ES module: import what you need
import {
  note,
  sound,
} from 'https://cdn.jsdelivr.net/npm/@liminal-hq/undertone@0.3.0/dist/index.min.js'

// a library that is not a module (Tone.js) sets a global: import it without a name
import 'https://cdnjs.cloudflare.com/ajax/libs/tone/15.5.79/Tone.min.js'
```

- The CDN must send CORS headers, and it is better to pin the version in the URL.
- Imports are the only network access, with one exception: the iframe can `fetch` samples, or play them in an `<audio>` element (set `crossOrigin = 'anonymous'`), from `https://cdn.freesound.org/previews/`. It can also `fetch` from the two CDNs of the imports, and from `https://cdn.jsdelivr.net/sm/`, where dev tools find source maps. Nothing else.
- **Libraries that build their own graph** are supported as far as nodes are concerned: the nodes they create show up in the graph, grouped under the object that owns them, and one template per source line for the nodes made for each note. Tone.js also gets a plain `AudioContext`. Details in [`packages/sandbox`](./packages/sandbox/README.md).
- Outside wada-wada the same file runs as it is in any browser page with `type="module"`, except for the runtime below.

### `@wada-wada/runtime`

The one name that is not a URL. It gives patterns (`play`, with mini-notation such as `'[kick <hat hat*2>]*2'`) and a `Clock`, see [its README](./packages/runtime/README.md).

```js
import { Clock, play } from '@wada-wada/runtime'
```

- wada-wada bundles it into the iframe and maps the name with an import map. This happens only when the code mentions it.
- It is a package of this repository (`packages/runtime`, not published to npm). It does not use the DOM, so it can be used elsewhere with an `AudioContext`.
- What it plays shows up in the app: `play()` makes clips, which become nodes of their own and can be started and stopped, and the instruments they call are found by `@instrument`.
- A file that imports it does not run in a plain browser page, because the name means nothing there without an import map.

## Several files in one

A line of the form `/// name` starts a section, which the sandbox turns into a virtual file of that name. A name such as `"white-noise-processor.js"` given to `audioWorklet.addModule` resolves to it. Other uses of the name, such as `import` or `fetch`, do not.

```js
/// index.js
const ctx = new AudioContext()
await ctx.audioWorklet.addModule('white-noise-processor.js')

/// white-noise-processor.js
registerProcessor(
  'white-noise-processor',
  class extends AudioWorkletProcessor {
    /* ... */
  },
)
```

- Text before the first marker is `index.js`. A file without markers is a single `index.js`. When a name comes twice, the last one wins: a `/// index.js` marker overrides the text before the first marker, which may then be a header comment.
- The marker must start the line and have one name after it.
- Layout blocks belong to the whole document, and are removed before it is split.
- **The name of the file.** A `/// name` line with nothing but space before it starts the main file, and `name` is what the app calls the file: in Save, in the Local menu and in the corner after a load. It takes the place of the name of the example or of the dropped file. Without it, or with `/// index.js`, the file has no name of its own. Inside, the main file is still `index.js`.
- Only `index.js` is read for instruments and shown as a graph.
- Outside wada-wada such a file runs as one script, so the sections would have to be saved as separate files first. Whether to keep this or to use real files is still open.

## Instruments

A function of the top level of the main file (`index.js`) with a `/** */` comment that has `@instrument` plays one note. The keyboard and pads of the UI call it.

```js
/**
 * @instrument
 * @param {number} time       @time
 * @param {number} frequency  @hz
 * @param {number} [velocity] @velocity  0..1
 * @returns {{ release(time: number): void }}
 */
const playPiano = (time, frequency, velocity = 0.7) => {
  /* … */
}
```

- Roles of parameters: `@time`, `@midi`, `@hz`, `@velocity`, `@duration`. Without a tag, names such as `time`, `note`, `freq` or `vel` give the role.
- With `@returns` (an object with `release(time)`) a note lasts until released. Without it a note is a one-shot.

The functions are found by [`instrumentsOf`](./packages/graph/README.md), and played from the UI with the roles turned into arguments.

## Variable sliders

A `const` of the top level of `index.js` with `@slider min max [step]` in the JSDoc comment right above it, and a number as its value, is a **Variable slider**: a node `slider:<variable>` that rewrites the number. Without `step` it is a hundredth of the range.

```js
/** @slider 24 60 1 */
const root = 40
```

While the code plays, what reads the variable later (an interval, an instrument, a pattern) gets the new value, and a param that is set to it alone changes at once. Code that runs only once, such as `root * 2` at the top level or the body of `list.map(…)`, makes the code run again when the drag ends. A limit: a function that the top level calls by its name, such as `build()`, counts as one that runs later, so what it built keeps the old value until the next run.

## Composites

A class that extends a node, such as `class Tremolo extends GainNode`, makes a node of several: the nodes its constructor makes are its members, and a cable to or from it goes to or from the composite. The menu adds two templates, `CompositeSource` (extends `ConstantSourceNode`: an output and no input) and `CompositeFX` (extends `GainNode`: the node itself is the input). They are plain code, to be changed. The conventions that they follow, which the app reads:

- **Parameters** are properties of the instance that are `AudioParam`s: `this.detune = range(apart.offset, 0, 50, 14)`. The one that drives several nodes can be a `ConstantSourceNode` whose `offset` is the param, connected to what it drives. `range(param, min, max, value)` defines `minValue`, `maxValue` and `defaultValue` on a param, which stays a real and connectable one: it reports the range and the default.
- **The output** is the last node inside, kept in a private field. `connect` and `disconnect` are overridden to go from it, and `connect` returns its argument, as the native one does.
- **The level**: `Object.defineProperty(this, 'gain', { value: output.gain, enumerable: true })` makes `gain` the level of the whole, in place of the node's own.
- **A parameter that is given to the constructor** (`new CompositeSource(ctx, { detune: 28 })`) is edited in place by the app. One that is set below it (`composite.width.value = 0.5;`) is a line that the app changes in place too.
- **What the node in the graph is.** The node of a composite is the node that `super(context)` makes, so what it shows are the params of that node, besides those the class defines:
  - A `CompositeSource` is a `ConstantSourceNode` that nothing is connected from (`connect` is overridden), so its own `offset` does nothing. It is there by the nature of what the class extends, and a property cannot be deleted from the instance, as it is on the prototype. The template hides it with `Object.defineProperty(this, 'offset', { value: undefined })`: an own property that is not listed shadows it. A class that does not have that line shows it. The params that count are those the class defines, and `gain`, the level of the output.
  - A `CompositeFX` is a `GainNode` and is the input: what is connected to it goes in through it. Its `gain` is not the input's own: it is redefined to be the gain of the output node, the level of the whole.

## Composite labels

A class that extends a node, such as `class Tremolo extends GainNode`, is drawn with a rotating hub. A `/** */` comment right above it with `@label` gives it a short text instead, shown on its nodes when "Labels" is on in the menu (hotkey `l`).

```js
/**
 * |x| over -1..1
 * @label |x|
 */
class Rectify extends Shaper {
  /* … */
}
```

- The text is the rest of the `@label` line. It is found by [`classLabels`](./packages/graph/README.md), by class name, in any section of the file.
- A node of a subclass does not take the label of its parent: each class names itself. A class without one keeps the hub.
- The text is drawn on one line. A long one gets smaller letters, and past the smallest size it is cut with an ellipsis.

## Inline tips

A `/** @tip text */` comment is a tip node on the graph, a text for whoever reads it, which does nothing. The nodes are `tip:@1`, `tip:@2`… in the order of the code (a tip of the [metadata block](#layout-blocks) has a name of its own instead).

```js
/** @tip The detune makes it thick. */
const osc = new OscillatorNode(ctx, { detune: 7 })
```

- It is about the first node that the statement right below it makes, or the next node in the code when that makes none. When the statement is a class, it is about every instance of it.
- The text is the rest of the comment, with the leading `*` of its lines taken away. Only comments in the main file (`index.js`) count.
- Picking the tip alone in the 3D view selects its text in the editor.
- Changing its text edits the comment, and deleting the node deletes the comment (and its line, when nothing else is on it). Its cables are not edited: what it is about is where the comment is.

## Info nodes

A `/** @info <id> */` comment right before a `console.info(…)` statement ties the call to the node `info:<id>`, which shows what the call said last, as a tip does. Without an id it is `info:info`.

```js
/** @info level */
console.info('level', gain.gain.value)
```

- The node exists when such a call exists in the main file (`index.js`). A `console.info` without the comment does nothing on the graph, and other `console` methods are not used.
- Several calls with the same id go to the same node, and the latest one wins. The text is only known while the code runs and is never written into the file; it is empty until the call is made, and starts over with a new run.
- Arguments are joined as `console.log` does: a string as it is, an object as JSON. The call still prints to the browser console.
- The node takes a place in `cells` and cables to what it is about, which are kept in `infos` of the [metadata block](#layout-blocks): `{ "level": { "to": [node ids] } }`.
- Nothing adds one from a menu: write the comment and the call.

## Layout blocks

Comments at the very end of the file, after all sections, with only whitespace between them. Each starts at the beginning of a line with `/* @wada`, and holds JSON.

```js
/* @wada
{
  "cells": { "osc": [0, 0], "amp": [1, 0] },
  "groups": { "echo": { "kind": "effect", "members": ["delayL", "delayR"] } },
  "keyboards": { "keys": { "instruments": ["playKick"] } }
}
*/
```

### Keys

| Key         | Block   | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cells`     | `@wada` | 3D view: node id to a cell of the honeycomb, `[q, r]`, and `[q, r, floor]` on a floor other than the first (a whole number, up or down). Not world coordinates                                                                                                                                                                                                                                                                                                                                                                                                     |
| `collapsed` | `@wada` | As `cells`, for the 3D view while the nodes made of others are collapsed (the menu item "Collapse composites", off to begin with). A node that is not in it is where `cells` has it, or else where it was                                                                                                                                                                                                                                                                                                                                                          |
| `groups`    | `@wada` | name to `{ "members": [node ids], "kind"?: "instrument" \| "effect" }`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `keyboards` | `@wada` | name to `{ "instruments": [function names], "pitch"?: lowest MIDI note, "range"?: semitones up from it, "thru"?: boolean }`. The node is `keyboard:<name>`. 60 and 12 without. A cable to a keyboard or pad is its id, `keyboard:<name>` or `pad:<name>`, in the `instruments` of the keyboard, pad or MIDI input that sends to it: the notes it is sent show as a dot at the foot of the keys of their note, on any octave, and are passed on to its own `instruments` unless `thru` is `false` (on without)                                                      |
| `pads`      | `@wada` | name to `{ "pitch"?: MIDI note, "instruments": [function names], "thru"?: boolean }`. The node is `pad:<name>`. The note is 60 without `pitch`. It takes cables like a keyboard: a dot shows when the note sent to it is its own, on any octave, and `thru` is as for a keyboard                                                                                                                                                                                                                                                                                   |
| `midi`      | `@wada` | name to `{ "channel"?: 1 to 16, "device"?: name of the device, "instruments": [function names] }`. The node is `midi:<name>`, notes from the MIDI devices of the computer. Every channel without `channel`, every device without `device`                                                                                                                                                                                                                                                                                                                          |
| `midiOut`   | `@wada` | name to `{ "channel"?: 1 to 16, "device"?: name of the device }`. The node is `midiout:<name>`, notes sent to the MIDI devices of the computer. 1 and every device without. A cable to it is its id, `midiout:<name>`, in the `instruments` of the keyboard, pad or MIDI input that sends to it                                                                                                                                                                                                                                                                    |
| `monitors`  | `@wada` | name to `{ "mode"?: "roll" \| "info" }`, roll without. The node is `monitor:<name>`, a live view of the notes sent to it, as bars that move left. A cable to it is its id, `monitor:<name>`, in the `instruments` of the keyboard, pad or MIDI input that sends to it                                                                                                                                                                                                                                                                                              |
| `analysers` | `@wada` | node id of an `AnalyserNode` of the code to `{ "mode"?: "wave" \| "spectrum" }`, wave without. How the node shows what it hears, in the views: it is not in the code. The app writes only `spectrum`                                                                                                                                                                                                                                                                                                                                                               |
| `clips`     | `@wada` | name of a sequence in the code to `{ "instruments": [node ids] }`: the cables of a `play()` clip to nodes that are not in the code, `keyboard:<name>`, `pad:<name>`, `monitor:<name>` and `midiout:<name>`. The name is the variable of the clip (`const beat = play(…)` is `beat`), or `#1`, `#2` for those without one, in the order of the code. The cables to instruments are in the code, in the voices of `play()`. A cable here sends each note of the clip, as it is made, and does not make a sound of its own (see [the routing](#app-specific-routing)) |
| `tips`      | `@wada` | name to `{ "text"?: string, "to"?: node ids }`. The node is `tip:<name>`, a text on the graph that does nothing. `to` is what it is about: a cable to each, which carries nothing, and an id that no node has is left alone. It can be another tip or an info (`tip:<name>`, `info:<id>`), but not itself. The text is `!` without `text`. Clicking it opens the code at its text                                                                                                                                                                                  |
| `infos`     | `@wada` | id of an [info node](#info-nodes) to `{ "to"?: node ids }`: the cable to each node it is about, another info or a tip included, as for `tips`. Its text is not here, it comes from the running code                                                                                                                                                                                                                                                                                                                                                                |
| `sliders`   | `@wada` | name to `{ "to"?: node id, "param"?: string, "min"?: number, "max"?: number, "step"?: number }`, a **Parameter slider**. The node is `slider:<name>`. It controls the parameter `param` of the node `to`: dragging it rewrites that number in the code. The range is 0 to 1 without `min` and `max` or when `min` is not below `max`, and the step a hundredth of the range                                                                                                                                                                                        |
| other keys  | either  | kept as they are                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

### App specific routing

Keyboards, pads, MIDI inputs and `clips` send notes to other nodes of the block. That is the one thing in a comment that is more than where things sit: it is how the app wires notes, and it is not part of the file as a program. The same file outside wada-wada makes the same sound, but its sequences send no notes to MIDI outputs, and keyboards and pads show none.

- **Notes of a sequence.** A clip made by `play()` of `@wada-wada/runtime` reports each note when it makes the event, about 0.1 s before it sounds, and the app sends it on at its time. With one instrument (`play("c3 e3", playPiano)`) the note is that of the word. With a map of instruments (`{ kick, snare }`) there is no note in the word, so the n-th key of the map is sent as the n-th semitone from C1 (24): `kick` is C1, `snare` is C#1. Keys keep the order they were written in. The instrument is not told this note, only what it is today.
- **A keyboard or pad that takes a clip's notes passes them on** to what it plays, unless its `thru` is off. If that is an instrument that the clip plays too, it sounds twice. Turn `thru` off for a display.
- A sequence that is made some other way (a timer, Tone.js `Transport`) sends nothing.

### Rules

- **Optional.** Without a block the graph is laid out automatically. Places are written when you first move something, and then for all nodes, so the rest stays where it was.
- **Names, not offsets.** A node id is the variable name, prefixed by the function name when inside one. A node without a variable gets its type and order, such as `BiquadFilterNode#2`.
- **Renames** in another editor leave an entry without a node. It is not matched to a new name yet.
- **A broken block never blocks the code.** It is reported and ignored, and is not written over without asking. This covers invalid JSON, a `version` other than `1`, and values of the wrong shape.
- **`@wada debug`** held `nodes`, the 2D places of a debug view that no longer exists: `{ "osc": { "x": 420, "y": 120 } }`. It is still read and kept as it is, and nothing uses or writes it.
- **Version.** It is `1` and implicit: it is not written. A `"version": 1` is read, and left out on the next write. Any other number is an unknown version.
- **`*/` must not appear** inside the JSON, so the comment can't end early. Escape it in strings as `*\/`.
