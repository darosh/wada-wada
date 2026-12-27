// The colours of what the host draws of a plugin: the knobs and lists that are made from its ports, and the editor of a plugin that
// names its colours as variables (`--fg`, `--accent` and the others, as the plugins of Jig Essentials do). A skin is drawn as its
// author made it.
//
// They are not decided here. The app says its colours once, in `app.css`, and gives them to the page that the plugin is drawn in
// (the `vars` of the sandbox): this reads them. A page without them (the plugin in a page of its own) gets a dark default.

export interface JigTheme {
  scheme: 'dark' | 'light'
  /** Text and the pointer of a knob. */
  fg: string
  /** Names, and what is secondary. */
  dim: string
  /** The accent of a control that is on. */
  accent: string
  /** The ground of a panel: the window has its own, so none. */
  panel: string
  /** The ground of a well, such as a display. */
  well: string
  /** The font of the app. */
  font: string
  /** The lines of a drawing. */
  line: string
  /** The track of a knob and the grid of a drawing. */
  grid: string
}

export const DARK: JigTheme = {
  scheme: 'dark',
  fg: '#e6e8eb',
  dim: '#a3acb6',
  accent: '#3d8bfd',
  panel: 'transparent',
  font: 'system-ui, sans-serif',
  well: '#0e1116',
  line: '#6b7685',
  grid: '#2b323c',
}

/** The theme of the page, and whether the page said it (the app did) or it is the default. */
export function pageTheme(root: Element = document.documentElement): {
  theme: JigTheme
  fromApp: boolean
} {
  const style = getComputedStyle(root)
  const get = (name: string, otherwise: string) => style.getPropertyValue(name).trim() || otherwise
  if (!style.getPropertyValue('--text').trim()) return { theme: DARK, fromApp: false }
  return {
    fromApp: true,
    theme: {
      scheme: style.colorScheme.includes('light') ? 'light' : 'dark',
      fg: get('--text', DARK.fg),
      dim: get('--text-dim', DARK.dim),
      accent: get('--row-active', DARK.accent),
      panel: 'transparent',
      font: get('--font', DARK.font),
      well: get('--page-bg', DARK.well),
      line: get('--text-dim', DARK.line),
      grid: get('--menu-rule', DARK.grid),
    },
  }
}

/** What goes in the page of an editor, after its own styles, for the variables that it names its colours by. */
export function editorSheet(theme: JigTheme): string {
  return `<style>:root{color-scheme:${theme.scheme};--fg:${theme.fg};--dim:${theme.dim};--accent:${theme.accent};--cut:${theme.accent};--panel:${theme.panel};--well:${theme.well};--line:${theme.line};--grid:${theme.grid}}html,body,button,select,input,output{font-family:${theme.font}}:focus-visible{outline:1px dashed ${theme.dim};outline-offset:-1px}</style>`
}
