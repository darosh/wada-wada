// The sources that the browser tests run: `examples/test/`. They are written for the tests, and
// do not change with the examples: a test that needs another feature gets a fixture of its own.
const files = import.meta.glob<string>('../../../examples/test/*.js', {
  query: '?raw',
  import: 'default',
  eager: true,
})

/** The source of `examples/test/<name>.js`. */
export function fixture(name: string): string {
  const code = files[`../../../examples/test/${name}.js`]
  if (code === undefined) throw new Error(`no fixture named ${name}`)
  return code
}
