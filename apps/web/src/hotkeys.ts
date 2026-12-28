// How the keys of the menu are written on this platform: `⌘C` on a Mac, `Ctrl+C` elsewhere.

const mac =
  typeof navigator !== 'undefined' &&
  /mac|iphone|ipad/i.test(
    (navigator as Navigator & { userAgentData?: { platform: string } }).userAgentData?.platform ??
      navigator.platform,
  )

const symbols: Record<string, string> = {
  Mod: '⌘',
  Ctrl: '⌃',
  Alt: '⌥',
  Delete: '⌫',
  Backspace: '⌫',
}
const names: Record<string, string> = { Mod: 'Ctrl', Delete: 'Del' }

/** The keys of a combination: `Mod+Z` is Mod and Z, and `Mod++` is Mod and the plus key. */
const keysOf = (spec: string) => spec.split(/\+(?=.)/)

/** `Mod+C` is `⌘C` or `Ctrl+C`. Several are told apart by a slash. */
export function hotkey(...specs: string[]): string {
  return specs
    .map((spec) => {
      const keys = keysOf(spec).map((key) => (mac ? symbols[key] : names[key]) ?? key)
      // symbols and single letters are written together, words are not: ⌘Z, Shift+Enter
      return keys.join(mac && keys.every((key) => key.length === 1) ? '' : '+')
    })
    .join(' / ')
}

/** The caps of one key combination, each as it is written on this platform: `Mod+C` is ⌘ and C. */
export const keycaps = (spec: string): string[] =>
  keysOf(spec).map((key) => (mac ? symbols[key] : names[key]) ?? key)
