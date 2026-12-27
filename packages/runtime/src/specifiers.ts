// The libraries that a script gets of wada-wada, and the two ways that it imports each: by its name (`@wada-wada/runtime`) and by its
// address, where it is served from (`https://darosh.github.io/wada-wada/runtime.min.js`, so that the script runs in a page of its own,
// with nothing around it). The app puts its own copy in the place of either, see `packages/sandbox`.

export const LIBRARY_NAMES = ['transport', 'runtime', 'plugins', 'plugins-gui'] as const
export type LibraryName = (typeof LIBRARY_NAMES)[number]

/** Where the files of the libraries are served from: the site of the app. */
export const LIBRARY_HOST = 'https://darosh.github.io/wada-wada/'

/** The address of a library. */
export const libraryUrl = (name: LibraryName) => `${LIBRARY_HOST}${name}.min.js`

/** The library that an import is of, by its name or by its address. */
export function libraryOf(specifier: unknown): LibraryName | undefined {
  if (typeof specifier !== 'string') return undefined
  return LIBRARY_NAMES.find(
    (name) => specifier === `@wada-wada/${name}` || specifier === libraryUrl(name),
  )
}
