// The libraries that a script may import by name (`@wada-wada/runtime` and the others): each is the source of a module that the frame
// makes into a blob and points the imports at. The sandbox does not know any of them: the app, or a project, says which there are
// and where their source is, so that a library may be added or replaced (with a faster build, or one served from elsewhere) without the
// sandbox changing. Those of this repository are the defaults.

import { libraryUrl } from '@wada-wada/runtime/specifiers'

export interface Library {
  /** The source of the module, as one file: what it imports of the others is by their names. */
  source(): Promise<string>
  /** The libraries that it imports, by name. */
  needs?: string[]
  /** The other specifiers that a script may import it by: its address, where it is served from. */
  aliases?: string[]
  /** It makes the windows of nodes: it is loaded whenever a window is opened, even if no script imports it. */
  gui?: boolean
}
export type Libraries = Record<string, Library>

/** What is sent to the frame: a library by name, with its source. A library comes after those that it needs. */
export interface LibrarySource {
  specifier: string
  /** The other specifiers of it. */
  aliases?: string[]
  source: string
  /** It makes windows: the frame loads it, which is when it says how. */
  gui?: boolean
}

export const DEFAULT_LIBRARIES: Libraries = {
  '@wada-wada/transport': {
    aliases: [libraryUrl('transport')],
    source: async () => (await import('virtual:wada-lib/transport')).default,
  },
  '@wada-wada/runtime': {
    aliases: [libraryUrl('runtime')],
    source: async () => (await import('virtual:wada-lib/runtime')).default,
    needs: ['@wada-wada/transport'],
  },
  '@wada-wada/plugins': {
    aliases: [libraryUrl('plugins')],
    source: async () => (await import('virtual:wada-lib/plugins')).default,
    needs: ['@wada-wada/transport'],
  },
  '@wada-wada/plugins-gui': {
    aliases: [libraryUrl('plugins-gui')],
    source: async () => (await import('virtual:wada-lib/plugins-gui')).default,
    needs: ['@wada-wada/plugins'],
    gui: true,
  },
}

/** Whether code imports the library, by its name in quotes, or by one of its other names. */
const imports = (code: string, specifier: string, aliases: string[] = []) =>
  [specifier, ...aliases].some((name) =>
    [`'`, `"`, '`'].some((quote) => code.includes(`${quote}${name}${quote}`)),
  )

/**
 * The libraries that the code imports, and what they need, in the order that they can be made in. With `gui`, also those that make windows.
 * Nothing when there are none: only code that imports a library pays for sending it.
 */
export async function librariesFor(
  libraries: Libraries,
  code: string,
  options: { gui?: boolean } = {},
): Promise<LibrarySource[] | undefined> {
  const wanted = Object.entries(libraries)
    .filter(
      ([specifier, library]) =>
        imports(code, specifier, library.aliases) || (options.gui && library.gui),
    )
    .map(([specifier]) => specifier)
  const ordered: string[] = []
  const add = (specifier: string) => {
    if (ordered.includes(specifier)) return
    for (const need of libraries[specifier]?.needs ?? []) add(need)
    ordered.push(specifier)
  }
  for (const specifier of wanted) add(specifier)
  if (!ordered.length) return undefined
  return Promise.all(
    ordered.map(async (specifier) => ({
      specifier,
      ...(libraries[specifier]!.aliases?.length ? { aliases: libraries[specifier]!.aliases } : {}),
      source: await libraries[specifier]!.source(),
      ...(libraries[specifier]!.gui ? { gui: true } : {}),
    })),
  )
}
