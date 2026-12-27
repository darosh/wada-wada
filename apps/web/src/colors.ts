// The colours of the app, which are in `app.css` and nowhere else: what the sandbox gives to the page of its frame, for the
// panels that it draws of a module (the knobs of a plugin, and the editor that the plugin brings, which are told them).

/** The custom properties of `app.css` that a panel of a module is drawn with, besides its font. */
export const PANEL_COLORS = [
  '--text',
  '--text-dim',
  '--page-bg',
  '--panel-border',
  '--menu-rule',
  '--row-hover',
  '--row-active',
] as const

/** Their values now, as colours: `var()` and the like are resolved by the page. */
export function appColors(root: Element = document.documentElement): Record<string, string> {
  const style = getComputedStyle(root)
  const found: Record<string, string> = {}
  for (const name of PANEL_COLORS) {
    const value = style.getPropertyValue(name).trim()
    if (value) found[name] = value
  }
  // the font is set on the page and not as a variable: it is given as one, for the panels of a module
  if (style.fontFamily) found['--font'] = style.fontFamily
  return found
}
