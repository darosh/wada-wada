# Agent API: `window.wada`

An AI agent that can run JavaScript in the page (Claude in Chrome, Playwright, a script of your own) can build, run and check patches through `window.wada`, without screenshots. Browsers that have WebMCP offer the same seven tools to their own agent as `wada_describe`, `wada_snapshot`, `wada_act`, `wada_query`, `wada_optimize`, `wada_observe` and `wada_check`.

While a call lasts the page shows "An AI agent is working…".

**It is silent by default.** Menu → "Silent agent". A run that the agent starts has no output, so nobody hears it, and everything is measured as if it were heard. The runs of the user are never silent. A silent run does not count as playing for the user: the Run button and Space start a run that is heard, in its place. It is stopped by itself 30 seconds after the last call, so `observe` may answer `not-running` after a pause: take the step `run` again. A browser that cannot make a context without an output reports `silentRuns: false` in `describe()` and the run says so in `errors`.

Every call returns a promise of JSON with `ok`. A failure is `{ ok: false, error: { code, message, hint? } }`; the hint says what to try.

## Start with `describe()`

```js
await window.wada.describe()
// { ok: true, version: 2, formatUrl: "https://raw.githubusercontent.com/darosh/wada-wada/main/FILE_FORMAT.md",
//   actions: [{ name, description, input: <JSON Schema> }, …],   // the seven tools
//   steps: [{ properties: { action: { const: 'setParam' }, … }, required }, …],   // the steps of act
//   capabilities: { playing: false, midi: true, silentRuns: true } }
```

A document is plain JavaScript that builds Web Audio nodes. The file format is a document of its own, `formatUrl` (the file of the repository, in Markdown): read it first, unless the user gave it with the task. `formatHint` says how: with a tool of the agent that fetches an address by itself (a shell with `curl`, a fetch tool), if it can reach the address, as a browser tool that returns page text may block text with `=` or `?` in it; else with `fetch(formatUrl)` in the page. It says what else is allowed, how composites are written and how the layout block works.

The layout blocks at the end of the file hold the places of the nodes, the groups, the keyboards and so on. They are not part of `document`: the text and its lines are those of the code, and the blocks are told apart as `layout`. `setSource` and `setLines` keep them. A `setSource` whose text ends with a block of its own replaces them, which is how to change what no step does (keyboards, pads, MIDI).

## `snapshot({ limit?, document? })`: what is there

```js
await window.wada.snapshot()
// { ok: true, document: "const ctx = new AudioContext();\nconst master = …",
//   view: { collapsed: false },
//   nodes: [{ id: "master", type: "GainNode", params: { gain: 3 }, props: {…}, line: 2,
//             muted: false, soloed: false, bypassed: false, position?: [q, r] or [q, r, floor], group?: "…" }, …],
//   edges: [{ id: "osc>master", from: "osc", to: "master", kind: "audio" }, …],
//   run: { playing: false, ready: true, pending: false, restarts: 0 }, errors: [], selected: [],
//   more?: <nodes left out> }
```

A transport of the code (`/** @transport */` above `const t = createTransport(ctx, …)`) is a node `transport:<name>`, and while the run plays it has `transport: { playing, bpm, signature: [beats, unit], bar, beatInBar }` (the bar and the beat from 1). The `bpm` is the one that the transport has now, which the step `transport` may have set: the code keeps the number it was made with.

`view.collapsed` says whether the nodes made of others are shown folded. Then `position` is the cell of the folded view, which has places of its own, and the members of a composite (`within` names it) are `hidden`: they are not on screen, whatever cell they have in the open view. A new node goes on the first free cell of the view that is on.

`view.floor` is the floor that the camera is on (0 is the first, 1 is one up, -1 one down): a new node goes on it, unless `add` says another.

The nodes stand on floors, one above the other. A cell is `[q, r]` on the first floor, and `[q, r, floor]` on any other, whole numbers; seen from above nodes do not overlap, so a `[q, r]` is free on every floor or on none: `move` and `add` with a cell that a node on any floor covers fail with `occupied`, and the nodes dropped or shifted by the user go to a free cell likewise. `position` has the floor when it is not the first.

The node of a composite is the one its `super()` makes. A `CompositeSource` is a `ConstantSourceNode`: its own `offset` does nothing. The class of the menu hides it, one made otherwise lists it, as `offset: 1`; the params that count are those the class defines and `gain`. In a `CompositeFX` (a `GainNode`) the node is the input, and its `gain` is the level of the output. `members` lists the nodes inside.

A cable that starts at a node inside a composite has `leaves`: the composite that it leaves. The composite is what a `connect` step names, while `from` of the cable is the last node inside it.

`run.restarts` is how many times the document was run on this session; `run.restartReason` says why the last of them was made when an edit made it that could not be put in place on what plays (such as "a statement was changed or removed: …"). An edit that is applied to what plays does not add to it; one that runs the document again does. Applied to what plays are changed numbers and waveform or filter type strings, added top-level statements, removed cables, clips, instruments and nodes (composites with all that they made), and removed param and property lines, which set back what the constructor gives or the default, and, in the options of a constructor, changed, added and removed values. Removing an option of the channels or of the constructor only, adding one that only the constructor takes, an unknown text value, a call in an option, or an option of a class of the document runs it again. It is run again for a changed statement, a timer or other call added before the end, a removed node of a class of the document that uses other names of the document or goes on by itself (timers, handlers), and a change of an instrument, a file, or imports other than of `@wada-wada/runtime`. A scenario can assert it (see [packages/scenario](./packages/scenario/README.md)).

Values are those of what plays, or else those that the code sets. At most 100 nodes come; `more` says how many are left.

## `act({ steps })`: change things

Steps are taken in order. A step that fails ends the call; the steps before it stay. A step may name what the one before it made: the call waits for the graph. A `setParam` on a run that plays also waits until the value shows in what plays, so the next `snapshot` has it, and there is no need to ask again. If it does not show within three seconds (the param may be automated), the step is `ok` with `seen: false`. When it did show, the step has `seen: true`. A run that does not play has no `seen`: the values come from the code.

```js
await window.wada.act({
  steps: [
    { action: 'add', nodeType: 'DelayNode' },
    { action: 'connect', from: 'delay', to: 'master' },
  ],
})
// { ok: true, steps: [ { ok: true, created: "delay", changed: ["delay"] },
//                      { ok: true, changed: ["delay", "master"] } ] }

await window.wada.act({ steps: [{ action: 'connect', from: 'nothing', to: 'master' }] })
// { ok: true, steps: [ { ok: false, error: { code: "unknown",
//     message: "there is no node 'nothing'", hint: "the nodes are: master, osc, delay, destination" } } ] }
```

A node is its id or its name (the part after the last `/`, ignoring case and accents). A name that fits several nodes is `ambiguous`, with the ids in the hint.

| `action`                   | Fields                                         | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `add`                      | `nodeType`, `cell?`, `floor?`                  | adds a node (in `cell`, or on the first free cell of `floor`, or of the floor of the camera), an instrument, a keyboard, a `CompositeSource`… (see `query`). The two composites come with a ready template of some 70 lines, not an empty class: a `CompositeSource` has three saws with `frequency`, `spread` (detune), `drift` and `gain`, and no panning. Read it with `query({ kind: 'line' })` before replacing it. **It is not connected to anything**: take a `connect` step. A param of a composite, such as its `width`, is set by a line below the node; a later `setParam` changes that line. |
| `connect` / `disconnect`   | `from`, `to`, `param?` / `edge`                | adds or removes a `connect`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `delete`                   | `node`                                         | removes the node and its statements                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `setParam` / `setProp`     | `node`, `param`/`prop`, `value`                | rewrites the value in the code, and applies it to what plays                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `setTip`                   | `node`, `text`                                 | sets the text of a tip, which is kept in the layout block                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `move`                     | `node`, `cell: [q, r] or [q, r, floor]`        | places a node in the 3D view, on a floor if the cell has one (the first floor otherwise)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `group` / `ungroup`        | `name`, `members` / `name`                     | groups, kept in the layout block                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `setSource`                | `code`                                         | replaces the code, the layout blocks staying unless the text has its own; refused with the parser's message (`syntax`) when it does not parse                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `setLines`                 | `from`, `to`, `code`                           | replaces the lines `from` to `to` (counted from 1, both included) with `code`; `to` = `from` - 1 inserts before `from`, an empty `code` deletes them. Refused when out of range or when the result does not parse                                                                                                                                                                                                                                                                                                                                                                                        |
| `importMidi`               | `base64`, `fidelity?`                          | reads a MIDI file (up to 2 MB, any format, every track and channel) and writes a clip for each, with their own clock and one placeholder instrument through a gain, in mini-notation with the repeats found. See [MIDI and patterns](#midi-and-patterns)                                                                                                                                                                                                                                                                                                                                                 |
| `newFile`                  |                                                | opens a new file as the menu File, New file does: an oscillator, a gain and the output, in a slot of its own. The document that was open stays in its slot                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `undo`                     |                                                | back to the text before the last change (100 are kept)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `run` / `stop`             |                                                | starts a run, silent if the setting says so, or stops it. A browser that needs a click first answers `needsUserAction: 'audio-start'`                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `play`                     | `instrument`, `note?`, `velocity?`, `seconds?` | plays an `@instrument` of the document                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `clip`                     | `node`, `state: 'start'\|'stop'`               | starts or stops a sequence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `transport`                | `node`, `state?: 'play'\|'stop'`, `bpm?`       | plays or stops a transport of the code, and sets its tempo (20 to 300), while it runs. One of `state` and `bpm` is needed. The code is not changed, and a transport that stops stays where it is                                                                                                                                                                                                                                                                                                                                                                                                         |
| `mute` / `solo` / `bypass` | `node`, `on`                                   | `bypass` lets the sound pass a node with one input and one output, such as a filter or a delay, from its input to its output; any other node is refused (`not-bypassable`). None of the three is written to the code                                                                                                                                                                                                                                                                                                                                                                                     |     |

A `setSource`, `setLines` or `undo` that changes only numbers is taken without a new run, and the number of a param that plays is put in place at once (the step waits for it, as `setParam` does). A number that only other code reads, such as a `const` that a param is computed from, is not heard until the next run: `run.pending` is `true` then.

While the user has typed over the document and has not run it, `act` answers `busy` and changes nothing.

### Reading and changing the document in pieces

The text is sent with `snapshot()`. A browser tool of the agent may block or cut such text (it has `=` and `?` in it, and some tools cut strings at about 1000 characters). Then take `snapshot({ document: false })`, which has the number of `lines` and no text, read the lines with `query({ kind: 'line', from })` (or the ones with a word, with `text`), and change them with the step `setLines`.

## `query({ text?, kind?, from? })`: what exists

Each item is `{ id, label }`. For `line` the `id` is the line number (as a string) and the `label` is the text of the line; `text`, the parameter, only picks which lines come. `kind` is `node` (the default), `nodeType` (what `add` takes), `instrument`, `example` or `line`: the lines of the document, each with its number as the `id`, and `text` picks the lines that have it. Fifty items come at a time. When there are others the answer has `more` (how many) and `next`: the `from` for the next answer, so that nothing is counted. For `line`, `from` is a line number, counted from 1 as the ids are (`from: 1` is the first line); for the others it is an offset counted from 0.

```js
await window.wada.query({ kind: 'nodeType', text: 'filter' })
// { ok: true, items: [{ id: "BiquadFilterNode", label: "BiquadFilterNode" }, { id: "IIRFilterNode", … }] }
```

## MIDI and patterns

A clip is `play("pattern", instrument, { clock })` of `@wada-wada/runtime`. The notation of the pattern is told in [its README](./packages/runtime/README.md#mini-notation) (`describe()` gives its address as `patternsUrl`): `a b`, `~`, `[a b]`, `<a b>`, `a,b`, `a*2`, `a/2`, `a!3`, `a@3`, `a(3,8)`. The first argument may be an array of strings, which are voices that play at once, one on each line in the code.

**`optimize({ notes, quartersPerBar?, bars?, fidelity? })`** turns notes into the shortest pattern that plays them. It changes nothing. `notes` are `{ at, length, note }`, with `at` and `length` in quarter notes from the start of the first bar, and `note` a MIDI number or a name (`"c4"`, `"f#3"`, `"bb2"`). A cycle is one bar. It finds the grid (16ths, triplets, 8ths), makes bars that nearly repeat exactly repeat as long as `fidelity` (default 0.95) of the notes stay, and writes the repeats with `!`, `*`, `<>` and `[…]/n`. Lengths are snapped, velocity is not kept.

```js
await window.wada.optimize({
  notes: [
    { at: 0, length: 1, note: 'c4' },
    { at: 2, length: 1, note: 'e4' },
    // …the same in the next bars
  ],
})
// { ok: true, pattern: "[[c4 ~ e4 ~]!16]/16", source: "[[c4 ~ e4 ~]!16]/16", bars: 16, quartersPerBar: 4,
//   fidelity: 1, chars: { before: 480, after: 19 } }
```

`source` is a string, or an array of strings when voices overlap: put it in `play(source, …)`. A clock with `cps = bpm / 60 / quartersPerBar` plays a bar in the time of a bar.

**`act` step `importMidi`** takes the bytes of a file as `base64` (the page of the agent has `fetch`, `FileReader` and `btoa`) and writes the clips in one edit, which `undo` takes back. The step answers with `imported`: `bpm`, `meter`, `cps`, the clips (`name`, `notes`, `bars`, `chars: { before, after }`, `fidelity`), `warnings` and what was `dropped` (velocity, controllers, pitch bend, program changes, tempo changes after the first). The clips play from the next cycle of the run (stop them with the step `clip`). They share one new `Clock` and one placeholder instrument, which sounds through a `GainNode` `voiceGain` at 0.5 because many notes can sound at once: set its `gain`, and replace the instrument with a better one. A file that is not MIDI, damaged or too large is `ok: false`, with the reason, and nothing is changed.

## `observe({ seconds?, nodes? })` and `check()`: hearing without ears

A run has to be going (take the step `run`). `observe` measures for `seconds` (0.5, at most 5) and gives numbers for each destination and each node asked for:

```js
await window.wada.observe({ seconds: 0.3 })
// { ok: true, seconds: 0.3, nodes: {},
//   destinations: [{ peak: 3, rms: 2.1206, dc: 0.0343, clipping: true, silent: false,
//                    correlation: 1, width: 0, bands: [0.261, 0.5972, 0.6389, 0.0561, 0, 0, 0, 0] }] }
```

- `peak`, `rms`: of the samples, 1 is full scale. `clipping` is a peak of 1 or more. `silent` is under -80 dBFS. `dc` is the mean, which should be about 0.
- `correlation` is 1 when both sides are the same, 0 when unrelated, -1 when opposite. `width` is 0 for mono, about 0.7 for two unrelated signals, 1 for opposite.
- `bands`: the energy, 0 to 1, in 0 to 100, 200, 400, 800, 1600, 3200, 6400 Hz and above.
- When the browser has not let audio start: `needsUserAction: 'audio-start'`, and no numbers.

`check()` measures and says what is wrong:

```js
await window.wada.check()
// { ok: true, findings: [
//   { code: "clipping", node: "master", message: "the output reaches 3.00, past full scale",
//     hint: "lower the gain of 'master', or put a gain below 1 before the destination" },
//   { code: "mono", message: "both sides of the output are the same", hint: "if a stereo image is wanted, detune or pan some voices apart" } ] }
```

Codes: `clipping`, `silent`, `error` (what the code threw), `dc-offset`, `mono`. An empty list means nothing was found.

## A round

1. `describe()` once. `snapshot()` to see the document.
2. `act` with `setSource`, or with small steps. Then the step `run`.
3. `check()`. Fix what it names with `act` (`setParam` for a level), and `check()` again. A change of a number is heard at once; wait a moment before measuring. A tenth of a second is enough for the levels, but the frequency bands average over longer: after a `solo`, a `mute` or a change that moves the spectrum a lot, wait about a second, or the first reading may still hold part of the old sound.
4. When something needs the user (`needsUserAction`), say so in plain words and wait.

What it cannot do: choose the output device, grant the permission for MIDI, or start audio in a browser that wants a click. Those are the user's.

## Scenarios

A script of steps and expectations, such as `expect restart 0`, can drive this API and be kept as a test: [packages/scenario](./packages/scenario/README.md).

### Running and recording one

In the app, Run, "Scenario…" takes a script and runs it, at a speed of .25× to 8×, or at FULL speed with no waiting at all, in a file of its own. Its Share button copies a link, `#scenario=…` (the script, compressed with PPMd and a list of the tokens of our own files, in base64url; links made before that are gzip and still open), which opens the app with the script in the panel, to be run by the one who opens it. A script can also be recorded from what is done to a patch, by the user or an agent, in the console:

```js
wada.scenario.record() // from the code that is there, and `run` if it plays
wada.scenario.stop() // ends it; prints and returns the script
wada.scenario.view() // the script so far, or the last one
wada.scenario.open() // the panel, with that script
```

While the patch plays, each edit is followed by `expect restart <n>`, with the reason as a comment where the document was run again. A recording is lost when the page is reloaded. In the DevTools, `copy(wada.scenario.view())` puts it on the clipboard.

## What the user can read afterwards

Every call of the latest session is kept in the browser, under `wada-wada:agent-session`: the time, the tool, what was asked, whether it worked, how long it took in ms, the code of an error, and for `act` what became of each step. A session is a run of calls with no gap of more than 15 minutes; the first call after a longer gap drops the old session and begins a new one. Code is not kept, only what it was: for `setSource`, `setLines` and the like `code` becomes `{ lines, first }` (the number of lines and the first one with something in it, cut at 80 characters), and `base64` of `importMidi` becomes `bytes`. Other texts over 300 characters are cut, with how many were left out. A read (`snapshot`, `query`, `observe`…) keeps what it asked and not its answer. At most 500 calls are kept, within about 200 KB. The user reads it in the app under View, Panels, "Show agent session", or in the console with `JSON.parse(localStorage.getItem('wada-wada:agent-session'))`. It stays in the browser of the user, and nothing sends it anywhere.
