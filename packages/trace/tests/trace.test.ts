import { expect, test } from 'vite-plus/test'
import { fileLabel, splitFiles, trace } from '../src/index.ts'

const section = (source: string) => ({ file: 'index.js', source, offset: 0, lineOffset: 0 })

/** Runs rewritten code and returns what it puts into `out`. */
function run(source: string) {
  const stack: number[] = []
  const __w = {
    enter: (id: number) => stack.push(id) - 1,
    exit: (depth: number, value: unknown) => ((stack.length = depth), value),
    n: (_: number, value: number) => value,
  }
  const out: unknown[] = []
  // eslint-disable-next-line typescript/no-implied-eval
  new Function('__w', 'out', trace(section(source)).code)(__w, out)
  return { out, depth: stack.length }
}

test('keeps values, `this` and chains', () => {
  const source = `
    const o = { n: 1, add(x) { this.n += x; return this } };
    o.add(2).add(3);
    const made = new (class { constructor() { this.v = o.n } })();
    out.push(made.v);
  `
  expect(run(source)).toEqual({ out: [6], depth: 0 })
})

test('does not break optional chains', () => {
  const source = `
    const nothing = undefined, o = { f: () => ({ g: () => 5 }) };
    out.push(nothing?.f().g(), nothing?.f().x, o?.f().g(), o.f?.().g(), (o?.f)().g());
  `
  expect(run(source).out).toEqual([undefined, undefined, 5, 5, 5])
})

test('leaves expressions with await alone', () => {
  const { sites } = trace(section(`await load(name()); const x = make(await y);`))
  expect(sites.map((s) => s.start)).toEqual([6, 11]) // load() and name(), not make()
})

test('records names, functions and literals', () => {
  const { sites } = trace(
    section(`const playHat = () => { const env = new GainNode(ctx, { gain: 0 }); };`),
  )
  expect(sites[0]).toMatchObject({ kind: 'new', variable: 'env', fn: 'playHat' })
  expect(sites[0]!.literals.map((l) => l.value)).toEqual([0])
})

test('positions count from the start of the whole document', () => {
  const document = '/// index.js\nfoo(1);\n/// worklet.js\nbar(2);\n'
  const [index, worklet] = splitFiles(document)
  expect([index!.file, worklet!.file]).toEqual(['index.js', 'worklet.js'])
  const [site] = trace(index!).sites
  expect(document.slice(site!.start, site!.end)).toBe('foo(1)')
  expect(site!.line).toBe(2)
  expect(worklet).toMatchObject({ source: 'bar(2);\n', lineOffset: 3 })
})

test('a document without markers is one index.js', () => {
  expect(splitFiles('a();')).toEqual([
    { file: 'index.js', source: 'a();', offset: 0, lineOffset: 0 },
  ])
})

test('the last section of a name wins: a marked index.js overrides the text before it', () => {
  const sections = splitFiles('// header\n/// index.js\na();\n/// w.js\nb();')
  expect(sections.map((s) => s.file)).toEqual(['index.js', 'w.js'])
  expect(sections[0]!.source).toBe('a();\n')
})

test('a first marker with nothing before it names the main file, which stays index.js inside', () => {
  const document = '\n/// song.js\na();\n/// w.js\nb();'
  expect(fileLabel(document)).toBe('song.js')
  const sections = splitFiles(document)
  expect(sections.map((s) => s.file)).toEqual(['index.js', 'w.js'])
  expect(sections[0]!.source).toBe('a();\n')
  expect(sections[0]!.offset).toBe(document.indexOf('a();'))
})

test('no name of its own: no marker, text before it, or index.js', () => {
  expect(fileLabel('a();')).toBeUndefined()
  expect(fileLabel('// header\n/// song.js\na();')).toBeUndefined()
  expect(fileLabel('/// index.js\na();')).toBeUndefined()
})

test('numbers inside functions can be changed, the others stay as they are', () => {
  const source = `const top = 5;
const f = (samples = 1024) => {
  x.value = 7;
  x.value = -8;
  g({ 7: a, [2]: 3 }, 5 .toFixed(), a-5, 2 ** -3);
};
`
  const { code, numbers } = trace(section(source))
  expect(numbers.map((n) => [n.value, n.live])).toEqual(
    [5, 1024, 7, -8, 2, 3, 5, 5, 2, -3].map((value, i) => [value, i > 0]),
  )
  for (const n of numbers) expect(Number(source.slice(n.start, n.end))).toBe(n.value)
  expect(code.split('\n')).toHaveLength(source.split('\n').length)
  expect(code).toContain('const top = 5;')

  const seen: number[] = []
  const __w = {
    enter: () => 0,
    exit: (_: number, value: unknown) => value,
    n: (_: number, value: number) => (seen.push(value), value),
  }
  const x = {}
  // eslint-disable-next-line typescript/no-implied-eval
  new Function('__w', 'x', 'g', 'a', `${code}f();`)(__w, x, () => {}, 1)
  expect(x).toEqual({ value: -8 })
  expect(seen).toEqual([1024, 7, -8, 2, 3, 5, 5, 2, -3])
})

test('tells node creations apart, and what is around them in the function', () => {
  const { code } = trace(
    section(`list.push(new GainNode(ctx)); each(() => ctx.createGain()); new Map(); create();`),
  )
  const entered = [...code.matchAll(/__w\.enter\(([^)]*)\)/g)].map((m) => m[1])
  // push, GainNode, each, createGain, Map, create
  expect(entered).toEqual(['0', '1, 1', '2', '3, 0', '4', '5'])
})

test('an instrument is registered after its declaration, without a site or a new line', () => {
  const source = `/** @instrument */
function hit(time) { return time }
/** @instrument
 * @returns {{ release(t: number): void }} */
const hold = (time) => ({ release() {} });
const other = () => 1;
`
  const { code, sites } = trace(section(source))
  expect(code.split('\n')).toHaveLength(source.split('\n').length)
  const registered: [string, unknown][] = []
  const __w = {
    enter: () => 0,
    exit: (_: number, value: unknown) => value,
    n: (_: number, value: number) => value,
    instrument: (name: string, fn: unknown) => registered.push([name, fn]),
  }
  // eslint-disable-next-line typescript/no-implied-eval
  new Function('__w', code)(__w)
  expect(registered.map(([name]) => name)).toEqual(['hit', 'hold'])
  expect(typeof registered[0]![1]).toBe('function')
  expect(sites).toEqual([])
})

test('says which sites will make a node or a connection', () => {
  const source = `const ctx = new AudioContext()
const osc = new OscillatorNode(ctx, { frequency: 2 })
const gain = ctx.createGain()
const noise = ctx.createBuffer(1, 8, 8)
document.createElement('a')
osc.connect(gain).connect(ctx.destination)
new AudioBuffer({ length: 8, sampleRate: 8000 })`
  const { sites, makes, connects } = trace(section(source))
  const text = (id: number) => source.slice(sites[id]!.start, sites[id]!.end)
  expect(makes.map(text)).toEqual(['new OscillatorNode(ctx, { frequency: 2 })', 'ctx.createGain()'])
  expect(connects.map(text)).toEqual([
    'osc.connect(gain).connect(ctx.destination)',
    'osc.connect(gain)',
  ])
})

test('a function that is stringified into a template is not instrumented', () => {
  const { code, sites, numbers } = trace(
    section(
      'function worklet() { registerProcessor("x", f(2)) }\nconst url = `(${worklet})()`\nmake(3)',
    ),
  )
  expect(code).not.toContain('__w.n(')
  expect(code.match(/__w\.enter/g)).toHaveLength(1) // only make(3)
  expect(sites).toHaveLength(1)
  expect(numbers.map((n) => n.value)).toEqual([3]) // not the 2 inside
})

test('a slider variable can be assigned, and is given a setter', () => {
  const source = '/** @slider 24 60 1 */\nconst root = 40\nout.push(() => root)\n'
  const { code, statements } = trace(section(source))
  expect(code).toContain('let   root = 40;__w.variable("root", (v) => (root = v));')
  expect(statements[0]!.code).toContain('__w.variable("root"')
  expect(code.split('\n')).toHaveLength(source.split('\n').length)
  const setters: ((v: number) => void)[] = []
  const out: (() => number)[] = []
  const __w = {
    enter: () => 0,
    exit: (_: number, value: unknown) => value,
    variable: (_: string, setter: (v: number) => void) => setters.push(setter),
  }
  // eslint-disable-next-line typescript/no-implied-eval
  new Function('__w', 'out', code)(__w, out)
  setters[0]!(50)
  expect(out[0]!()).toBe(50)
})

test('a tagged console.info passes its arguments through __w.say, without a new line', () => {
  const source = `/** @info a */ console.info("x", 1)
console.info("plain")
function f() {
  /** @info b */
  console.info()
}`
  const { code } = trace(section(source))
  expect(code.split('\n')).toHaveLength(source.split('\n').length)
  expect(code).toContain('console.info(...__w.say("a", ["x", 1]))')
  expect(code).toContain('console.info("plain")')
  expect(code).toContain('console.info(...__w.say("b", []))')
})

test('the arguments of a tagged console.info reach __w.say and console.info', () => {
  const said: [string, unknown[]][] = []
  const printed: unknown[][] = []
  const __w = {
    enter: () => 0,
    exit: (_: number, value: unknown) => value,
    n: (_: number, value: number) => value,
    say: (id: string, args: unknown[]) => (said.push([id, args]), args),
  }
  const { code } = trace(section('/** @info a */ console.info("x", ...[1, 2],)'))
  const console = { info: (...args: unknown[]) => printed.push(args) }
  // eslint-disable-next-line typescript/no-implied-eval
  new Function('__w', 'console', code)(__w, console)
  expect(said).toEqual([['a', ['x', 1, 2]]])
  expect(printed).toEqual([['x', 1, 2]])
})
