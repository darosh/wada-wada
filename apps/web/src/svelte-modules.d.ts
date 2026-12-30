// Svelte 5.64 no longer declares what a `.svelte` import is, and `vp check` does not read Svelte files
declare module '*.svelte' {
  import type { Component } from 'svelte'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const component: Component<any, any, any>
  export default component
}
