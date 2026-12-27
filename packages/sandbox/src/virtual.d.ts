declare module 'virtual:wada-loudness' {
  /** The source of the worklet that measures loudness, registered as `wada-loudness`. */
  const source: string
  export default source
}

declare module 'virtual:wada-lib/*' {
  /** The source of a library of this repository (`transport`, `runtime`, `plugins`, `plugins-gui`) as one module. */
  const source: string
  export default source
}
