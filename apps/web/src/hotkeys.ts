// How the keys of the menu are written on this platform: `⌘C` on a Mac, `Ctrl+C` elsewhere.

const mac =
  typeof navigator !== 'undefined' &&
  /mac|iphone|ipad/i.test(
    (navigator as Navigator & { userAgentData?: { platform: string } }).userAgentData?.platform ??
      navigator.platform,
  )

const symbols: Record<string, string> = {
  Mod: '⌘',
  Shift: '⇧',
  Alt: '⌥',
  Enter: '↵',
  Delete: '⌫',
}
const names: Record<string, string> = { Mod: 'Ctrl', Delete: 'Del' }

/** `Mod+C` is `⌘C` or `Ctrl+C`. Several are told apart by a slash. */
export function hotkey(...specs: string[]): string {
  return specs
    .map((spec) => {
      const keys = spec.split('+')
      return mac
        ? keys.map((key) => symbols[key] ?? key).join('')
        : keys.map((key) => names[key] ?? key).join('+')
    })
    .join(' / ')
}
