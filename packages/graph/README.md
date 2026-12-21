# @wada-wada/graph

The graph model shared by the other packages. A node is a place in the source that creates a Web Audio node, not a live instance, and an edge is a connection between two of them. The package turns what the sandbox observed into such a graph and links it to the source text in both directions. It also edits that text on behalf of a view, and reads and writes the metadata block. It uses [acorn](https://github.com/acornjs/acorn) and [eslint-scope](https://github.com/eslint/js/tree/main/packages/eslint-scope) to read code, and does not touch Web Audio.

## Usage

### `buildGraph(report, sites): Graph`

Takes a `Report` (what was observed while the code ran) and the `SourceSite[]` table made by `trace` from `@wada-wada/trace`. Sites in the report are indexes into that table.

The sites here belong to this document:

```js
const amp = new GainNode(ctx, { gain: 0.5 })
amp.connect(ctx.destination)
```

```ts
import { buildGraph } from '@wada-wada/graph'

const graph = buildGraph(
  {
    contexts: [{}], // one per AudioContext
    nodes: [
      {
        key: '0:GainNode',
        type: 'GainNode',
        site: 0,
        created: 1,
        collected: 0,
        started: 0,
        ended: 0,
        params: {},
        props: {},
      },
    ],
    edges: [
      {
        from: '0:GainNode',
        to: 'destination:0', // the destination of the first context
        output: 0,
        input: 0,
        sites: [1],
        live: 1,
        total: 1,
      },
    ],
  },
  sites,
)
```

The result, with the source sites shortened:

```ts
{
  nodes: [
    {
      id: "amp",
      key: "0:GainNode",
      type: "GainNode",
      source: { line: 1, start: 12, end: 44, kind: "new", variable: "amp" /* … */ },
      instances: { created: 1, alive: 1, started: 0, ended: 0 },
      params: {},
      props: {},
    },
    { id: "destination", type: "AudioDestinationNode" /* … */ },
  ],
  edges: [
    {
      id: "amp>destination",
      from: "amp",
      to: "destination",
      kind: "audio",
      output: 0,
      input: 0,
      sources: [{ line: 2, start: 46, end: 74, kind: "call" /* … */ }],
      live: 1,
      total: 1,
    },
  ],
}
```

Node ids come from names in the source, so they survive edits elsewhere in the file:

| Created as                              | Node id         |
| --------------------------------------- | --------------- |
| `const env = …` inside `playHat`        | `playHat/env`   |
| a second `env` inside `playHat`         | `playHat/env#2` |
| a `GainNode` that goes into no variable | `GainNode#1`    |

A node inside a library object is named after the way to it, such as `plucky/lfcf/input/filter`, and has that way in `group`.

A function that setup code calls from several places makes a node for each call, and the caller goes in front of the name: `chorus/lfo/osc` and `tremolo/lfo/osc`. The calls that led to such a node are in `via`, outermost first, and a view can use them to group by call. A call written inside the function itself, such as a `map`, is no call in. A function that a timer or a note calls too is one node, as `ReportNode.voiced` says, and has no `via`.

A node also has `inputs` and `outputs`, how many of each it has.

A class of the code that extends a node, such as `class Tremolo extends GainNode`, is a composite: the nodes that its constructor made are its `members`, and each has it as what it is `within`. This holds when the composite is made by a timer or a note too, where `via` is left out: the report keeps the calls in `ReportNode.nest` for that, and only the grouping reads it.

A connection into a parameter is a `"modulation"` edge, with an id such as `amp>amp.gain`.

### `collapseGraph(graph, collapsed): Graph`, `cablesBehind(graph, view, id): string[]`

`collapseGraph` is the view in which the members of the composites listed in `collapsed` are out of sight: a cable that went to or from a member goes to or from the composite, and the ones between members are gone. Such a cable has an id of its own (`note>destination`) that the graph of the document does not have. `cablesBehind` says which cables of the document it stands for, found by the places of the code that connect them, so that a selected cable of the view can be shown, watched and removed.

### `sourcesOf(graph, id): SourceSite[]`

Every place in the source that concerns a node or edge, the creation first. An unknown id gives `[]`.

```ts
sourcesOf(graph, 'amp>destination').map((s) => s.line) // [2]
```

### `findAt(graph, position): string[]`

The ids of the nodes and edges of the smallest piece of source around a character position.

```ts
findAt(graph, 15) // ["amp"]
findAt(graph, 50) // ["amp>destination"]
findAt(graph, 0) // []
```

### `editChanges(document, graph, edit): Change[]`

The changes that an edit makes to the document the graph was made from. Only the affected pieces are replaced. What can't be done safely throws an `Error` that says why.

```ts
import { applyChanges, editChanges } from '@wada-wada/graph'

const changes = editChanges(document, graph, { type: 'add', nodeType: 'DelayNode' })
const next = applyChanges(document, changes)
// … plus `const delay = new DelayNode(ctx);` at the end of index.js
```

| Edit                                                                                | Does                                                              | Refused when                                                    |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------- |
| `{ type: "set", field, value }`                                                     | rewrites a number found with `paramEditing`                       | it would make the code throw, such as 0 for an exponential ramp |
| `{ type: "setParam", node, param, value }`                                          | rewrites the value of a parameter, or adds `node.param.value = …` | it is computed or automated                                     |
| `{ type: "setProp", node, prop, value }`                                            | rewrites a property such as `type`, or adds `node.prop = …`       | it is computed or set in several places                         |
| `{ type: "add", nodeType }`                                                         | adds a node, one of `nodeTypes`, and starts it if it is a source  | there is no top-level `AudioContext`                            |
| `{ type: "add", nodeType: "Instrument" \| "Clip" \| "Keyboard" \| "Pad" \| "Tip" }` | adds a template `@instrument`, a `play(…)`, a keyboard or a pad   | no top-level `AudioContext` (a keyboard and a pad need none)    |
| `{ type: "connect", from, to, param? }`                                             | adds a `connect`                                                  | a node is not a top-level `const`, or has no input or output    |
| `{ type: "disconnect", edge }`                                                      | removes the `connect` lines                                       | it is inside a block or function, or disconnected again later   |
| `{ type: "delete", node }`                                                          | removes the declaration and every statement about the node        | the variable is used in any other way                           |
| `{ type: "move", positions }`                                                       | saves node places in the metadata block                           | the block is broken                                             |
| `{ type: "group", name, members }`, `{ type: "ungroup", name }`                     | saves or drops a group                                            | the block is broken                                             |

Edits of instruments, sequences and keyboards go through the same `connect`, `disconnect`, `delete` and `add`, see `eventsOf` below. `isMetaEdit(edit)` is true for those that only change the metadata block, which need no new run.

`removalReason(document, graph, edit)` says why a `delete` or `disconnect` would be refused, and nothing when it would not.

`connect`, `disconnect`, `delete` and `add` change which calls the code makes, so it has to run again to give a new graph.

### `instrumentsOf(document): Instrument[]`

The functions of the top level of `index.js` that have a JSDoc comment with `@instrument`, and the role of each parameter (`time`, `midi`, `hz`, `duration`, `velocity`, or none). See `doc/concept/instruments.md`. Code that can't be parsed has none. `instrumentsIn(source, offset?, lineOffset?)` reads one file.

```ts
instrumentsOf(`/**
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 * @returns {{ release(time: number): void }}
 */
const hold = (time, frequency) => ({ release() {} });`)
// [{ name: "hold", gate: true, pitch: "hz", line: 7, description: "",
//    params: [{ name: "time", role: "time", optional: false }, { name: "frequency", role: "hz", … }], … }]
```

`gate` is true when the comment has `@returns`: the function returns a voice with `release(time)`, and a note lasts until it is released. Without it a note is a one-shot. `pitch` is the role of the note it takes, if any. Without a tag, the names `time`, `when`, `note`, `midi`, `hz`, `freq`, `frequency`, `dur`, `duration`, `velocity` and `vel` give the role.

### Sliders: `variableSlidersOf(document)`, `sliderEdit(graph, edit)`, `sliderReads(document, name)`

A **Variable slider** is a `const` of the top level of `index.js` with `/** @slider min max [step] */` right above it and a number as its value; `variableSlidersOf` lists them, and `eventsOf` makes a node `slider:<variable>` of each. A **Parameter slider** is an entry of `sliders` in the metadata block, `slider:<name>`, with a `control` cable to the parameter that it controls. `sliderEdit` turns a `setParam` of the `value` of a connected Parameter slider into the `setParam` of its target. `sliderReads` says how many params read the variable alone where the code runs once, and whether anything else does, so that the new value is not seen without a new run. See `FILE_FORMAT.md`.

### `classLabels(document): Record<string, string>`

The `@label` of each class that has one in the JSDoc comment right above it, by class name: `/** @label |x| */ class Rectify extends Shaper {}` gives `{ Rectify: '|x|' }`. The 3D view shows it on nodes of that type, in place of the sign of a composite. Found with a pattern, so code that can't be parsed still has its labels.

### `eventsOf(document): { nodes, edges }`, `withEvents(graph, document): Graph`

Instruments, sequences and keyboards as nodes, made from the document and not observed, so `sandbox.run()` and `sandbox.update()` both return them. Their ids have a prefix, so they never meet those of audio nodes, and `meta.nodes` can hold their places:

| Node                   | Type         | Comes from                                                                              | Cable (`kind: "event"`)                                                                                                           |
| ---------------------- | ------------ | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `instrument:playKick`  | `Instrument` | a function with `@instrument`                                                           | in                                                                                                                                |
| `clip:left`, `clip:#1` | `Clip`       | a top-level `play(…)` of `@wada-wada/runtime`, named by its variable                    | out, to each instrument of its `voices` object or argument                                                                        |
| `keyboard:keys`        | `Keyboard`   | `keyboards` of the metadata block: `{ "keys": { "instrument": "playKick" } }`           | out, to the one instrument it plays. `setParam` of `pitch` (lowest note, 60) or `range` (semitones up, 12, 1 to 48) sets its keys |
| `pad:pad`              | `Pad`        | `pads` of the metadata block: `{ "pad": { "pitch": 36, "instruments": ["playKick"] } }` | out, to each instrument it plays. `setParam` of `pitch` sets its note                                                             |
| `tip:tip`              | `Tip`        | `tips` of the metadata block: `{ "tip": { "text": "!" } }`                              | none. Its `source` is the string of its text. `tipsOf(document)` finds tips without parsing the code                              |

A cable such as `clip:left>instrument:playPiano` has the entry of the voices as its source. In `connect`, a sequence gets a new entry `{ …, bass: playBass }` (the pattern is yours to change), and `disconnect` takes it out unless the pattern still uses the word. `connect` to a sequence that plays one instrument for all notes (`play("c3 e3", playPiano)`) points it at the new one; `disconnect` of it is refused, as its words are notes. Voices that are not a plain object, or a pattern that is not a plain string, are refused too, and an instrument declared below the sequence. `delete` is refused while a sequence plays an instrument, or the code uses the variable.

The node has `event`: `{ kind: "instrument", name, pitch, gate, description }`, `{ kind: "clip", name, pattern }` (`name` is what the runtime lists the clip as), `{ kind: "keyboard", pitch, range, thru }` (lowest MIDI note and semitones up from it, C to C by default; `thru`, on by default, is whether the notes it is sent are passed on) or `{ kind: "pad", pitch, thru }` (a MIDI note). A keyboard and a pad take notes as well as send them: another keyboard, a pad or a MIDI input can be connected to them, as long as the notes do not go round in a loop.

### `propEditing(document, graph, node, prop): PropEditing`

As `paramEditing`, for a property: `main` is what the code writes for it, `addable` that a line can be added, and `reason` why neither. `choicesOf(nodeType, prop)` lists the values of a property that takes one of a few strings. It does not say whether the browser takes a value: try it with the sandbox's `setProp`.

### `paramEditing(document, graph, node, param): ParamEditing`

What of one parameter can be changed.

```ts
// master.gain.value = MASTER_LEVEL;
paramEditing(document, graph, 'master', 'gain')
// { main: { value: 0.45, constant: "MASTER_LEVEL", affects: [/* lines */], … }, inputs: [], live: true }
```

- `main`: the number that is the value
- `inputs`: without a `main`, the numbers that go into it, such as the arguments of automation calls
- `addable`: no line sets it, but one can be added
- `reason`: why there is no `main`
- `live`: a new value can be applied to what is playing, with nothing left for the next run

### `readMeta(document)`, `writeMeta(document, meta)`, `stripMeta(document)`

The `/* @wada … */` comment at the end of a document, with node places and groups. `readMeta` gives `{ meta, start, error }`. A broken block has an `error` and no `meta`, and `writeMeta` refuses to replace it. `writeMeta` returns changes, like `editChanges`.

### `splitFiles(document): Section[]`

The `/// name` sections of a document. See `@wada-wada/trace`, which re-exports it.

### `emptyGraph(): Graph`

```ts
emptyGraph() // { nodes: [], edges: [] }
```

### Types

- Graph: `Graph`, `GraphNode`, `EventInfo`, `EventType`, `eventTypes`, `isEventNode`, `GraphEdge`, `GroupStep`, `EdgeKind`, `ParamUse`
- Instruments: `Instrument`, `InstrumentParam`, `Role`, `roles`
- Editing: `Edit`, `NodeType`, `Change`, `ParamEditing`, `Field`, `Meta`, `MetaGroup`, `MetaBlock`, `Position`
- Source: `SourceRange`, `SourceSite`, `SourceLiteral`
- Input of `buildGraph`: `Report`, `ReportNode`, `ReportEdge`, `ReportPart`
- While playing: `NodeLive` (parameter values, settings and signal level of a node), `ScopeData` (waveform and spectrum of one output)
