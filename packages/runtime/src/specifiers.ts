// The libraries that a script gets of wada-wada (the others are of the app), and the two ways that it imports each: by its name (`@wada-wada/runtime`) and by its
// address, where the npm package is served from (`https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js`, so that the script runs in a
// page of its own, with nothing around it). The app puts its own copy in the place of either, see `packages/sandbox`.

export const LIBRARY_NAMES = ['runtime', 'plugins'] as const
export type LibraryName = (typeof LIBRARY_NAMES)[number]

/** The address of a library, of its latest version. An address of a version (`@wada-wada/runtime@0.1.0`) is not one of these: it loads that version. */
export const libraryUrl = (name: LibraryName) =>
  `https://cdn.jsdelivr.net/npm/@wada-wada/${name}/index.min.js`

/** Where the file was served from before the packages, GitHub Pages: scripts of that time still import it. */
const legacyUrl = (name: LibraryName) => `https://darosh.github.io/wada-wada/${name}.min.js`

/** All the addresses that the app answers with its own copy. */
export const libraryAddresses = (name: LibraryName) => [libraryUrl(name), legacyUrl(name)]

/** The library that an import is of, by its name or by its address. */
export function libraryOf(specifier: unknown): LibraryName | undefined {
  if (typeof specifier !== 'string') return undefined
  return LIBRARY_NAMES.find(
    (name) => specifier === `@wada-wada/${name}` || libraryAddresses(name).includes(specifier),
  )
}
