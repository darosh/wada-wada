# @wada-wada/trace

Source instrumentation for user code. It splits a document into files, parses the JavaScript, and wraps calls, constructions and property assignments so that whatever runs the code knows which place in the source is active. This is how a node in the graph can point back at the line that made it. No newlines are added, so line numbers in errors stay correct.

## Usage

### `splitFiles(document): Section[]`

It lives in `@wada-wada/graph`, which needs it for editing, and is re-exported here. A document can hold several files, each started by a `/// name` line. Text before the first marker belongs to `index.js`.

```ts
import { splitFiles, trace } from '@wada-wada/trace'

const sections = splitFiles(`const amp = new GainNode(ctx, { gain: 0.5 });
amp.connect(ctx.destination);
/// worklet.js
registerProcessor("noise", Noise);
`)
```

```ts
;[
  {
    file: 'index.js',
    offset: 0, // characters before the section
    lineOffset: 0, // lines before the section
    source: 'const amp = new GainNode(ctx, { gain: 0.5 });\namp.connect(ctx.destination);\n',
  },
  {
    file: 'worklet.js',
    offset: 91,
    lineOffset: 3,
    source: 'registerProcessor("noise", Noise);\n',
  },
]
```

### `trace(section): { code, sites, numbers }`

Takes one `Section`, parsed as an ES module, and throws a `SyntaxError` if it can't be parsed.

```ts
const { code, sites } = trace(sections[0])
```

`code` is the rewritten source:

```js
const amp = __w.exit(__w.enter(0, 0), new GainNode(ctx, { gain: 0.5 }))
__w.exit(__w.enter(1), amp.connect(ctx.destination))
```

`sites` describes each wrapped expression, indexed by the first number passed to `__w.enter`. A call that makes an audio node (`new …Node()` or `.create…()`) passes a second one: how many wrapped expressions are around it in its function. Positions and lines count from the start of the whole document.

```ts
;[
  {
    file: 'index.js',
    start: 12,
    end: 44,
    line: 1,
    kind: 'new', // or "call", "assign"
    variable: 'amp',
    literals: [{ start: 38, end: 41, value: 0.5 }],
  },
  { file: 'index.js', start: 46, end: 74, line: 2, kind: 'call', literals: [] },
]
```

A site inside a function also has its name in `fn`. Expressions containing `await` or `yield` are not wrapped.

Numbers inside functions are wrapped too, so they can be changed while the code runs:

```js
const hit = () => osc.start(__w.n(0, 0.5))
```

`trace` also returns `numbers`, indexed by that id, with `-8` counted as one number. Those outside functions are listed with `live: false` and left as they are, because they are only read once.

A function with a JSDoc `@instrument` (see `instrumentsOf` in `@wada-wada/graph`) is made known by name right after its declaration, with the role of each parameter (`null` for none) and whether it returns a voice, with no site and no new line:

```js
const playKick = (time) => { … };__w.instrument("playKick", playKick, ["time"], false);
```

### Running the result

The rewritten code expects a global `__w`, which the caller provides:

```ts
const stack: number[] = []
globalThis.__w = {
  enter: (id) => stack.push(id) - 1, // returns the depth to go back to
  exit: (depth, value) => ((stack.length = depth), value),
  n: (id, value) => value, // or another value for that number
  instrument: (name, fn, roles, gate) => {}, // only when the code declares instruments
}
// while an expression runs, stack.at(-1) is its index in `sites`
```
