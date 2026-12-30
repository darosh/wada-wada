// The keys of the app itself, next to those that play notes.

/** The code editor and other fields keep their keys. A slider takes no letters. */
export const typed = ({ target }: Event) =>
  target instanceof Element &&
  !!target.closest('input:not([type=range]), select, textarea, [contenteditable], .monaco-editor')

/**
 * Space alone, or Shift+Enter, outside a field (the code has its own Shift+Enter). It is not a
 * note, and it must not click a focused button too.
 */
export const isRunKey = (event: KeyboardEvent) =>
  !event.ctrlKey &&
  !event.metaKey &&
  !event.altKey &&
  !typed(event) &&
  (event.code === 'Space' ? !event.shiftKey : event.key === 'Enter' && event.shiftKey)

/** Mod+Enter outside the fields applies the typed code. In the code the editor has its own. */
export const isApplyKey = (event: KeyboardEvent) =>
  (event.metaKey || event.ctrlKey) &&
  !event.shiftKey &&
  !event.altKey &&
  event.key === 'Enter' &&
  !typed(event)

/** Mod+Z outside the fields, which keep their own undo. */
export const isUndoKey = (event: KeyboardEvent) =>
  (event.metaKey || event.ctrlKey) &&
  !event.shiftKey &&
  !event.altKey &&
  event.key.toLowerCase() === 'z' &&
  !typed(event)

/** Mod+S anywhere: it would save the page of the browser. */
export const isSaveKey = (event: KeyboardEvent) =>
  (event.metaKey || event.ctrlKey) &&
  !event.shiftKey &&
  !event.altKey &&
  event.key.toLowerCase() === 's'

/** Shift+Escape anywhere but in the code: shows the editor if need be, and goes into it. */
export const isFocusEditorKey = (event: KeyboardEvent) =>
  event.key === 'Escape' &&
  event.shiftKey &&
  !event.ctrlKey &&
  !event.metaKey &&
  !event.altKey &&
  !(event.target instanceof Element && event.target.closest('.monaco-editor'))

/** The letters of the app. */
const letters = {
  o: 'balls',
  w: 'wireframe',
  g: 'grid',
  l: 'labels',
  t: 'theme',
  f: 'fullscreen',
  c: 'collapse',
  b: 'bypass',
  m: 'mute',
  s: 'solo',
  n: 'scenario',
  d: 'technical',
  a: 'autopilot',
  e: 'camera',
  x: 'flowFx',
  p: 'screenshot',
} as const

export type KeyAction =
  | 'run'
  | 'escape'
  | 'remove'
  | 'previous'
  | 'next'
  | 'floorUp'
  | 'floorDown'
  | 'tiltUp'
  | 'tiltDown'
  | 'turnLeft'
  | 'turnRight'
  | 'dollyIn'
  | 'dollyOut'
  | 'panLeft'
  | 'panRight'
  | 'panAway'
  | 'panToward'
  | 'cameraOver'
  | 'recordAudio'
  | 'recordVideo'
  | 'hotkeys'
  | (typeof letters)[keyof typeof letters]

/**
 * Space and Shift+Enter run and stop. Escape shows or hides the editor over the 3D view. Delete removes the selected node or cable. `o` the balls, `w` the wireframe and `g` the
 * grid, `l` the labels of classes, `t` the theme, `[` and `]` load the example or local file before and after, `b` bypasses, `m` mutes and `s` solos, and `f` goes full screen, `c` collapses the nodes that are made of others, and `n` shows or hides the panel of
 * scenarios, to run or record one, while recording `e` writes the camera (with Shift as a flight of 3 s) and `p` a shot, `x` shows or hides the flow of signals along the links, and `d` swaps the discs for the technical boxes, and `a` starts and ends the autopilot, which films the patch by itself, and `r` starts and ends a recording of the sound, with Shift of the 3D view and the sound. With a keyboard of the graph selected the letters are notes.
 */
export function keyAction(event: KeyboardEvent, keyboardSelected: boolean): KeyAction | undefined {
  if (typed(event)) return
  if (event.key.startsWith('Arrow')) return arrowKey(event)
  if (event.repeat || event.metaKey) return
  const step = bracketAction(event, keyboardSelected)
  if (step) return step
  if (event.ctrlKey || event.altKey) return
  if (isRunKey(event)) return 'run'
  if (event.key === 'Escape' && !event.shiftKey) return 'escape'
  if (event.key === 'Delete' || event.key === 'Backspace') return 'remove'
  const symbol = symbolAction(event)
  if (symbol) return symbol
  if (keyboardSelected) return
  // the one letter that Shift changes: the sound alone, or the picture with it
  if (isLetter(event, 'r')) return event.shiftKey ? 'recordVideo' : 'recordAudio'
  // the camera with a time to fly there
  if (isLetter(event, 'e') && event.shiftKey) return 'cameraOver'
  if (event.shiftKey) return
  return letterAction(event)
}

/** The keys that are symbols: they are Shift and another key on many layouts, so Shift does not count. */
function symbolAction(event: KeyboardEvent): KeyAction | undefined {
  // + is Shift and = on most layouts, - and _ are on one key
  if (event.key === '+' || event.key === '=') return 'floorUp'
  if (event.key === '-' || event.key === '_') return 'floorDown'
  // ? is Shift and / on most layouts
  if (event.key === '?') return 'hotkeys'
}

/** Shift and the arrows tilt the camera, as the panel at the side does. */
const tiltAction = (event: KeyboardEvent): KeyAction | undefined =>
  event.key === 'ArrowUp' ? 'tiltUp' : event.key === 'ArrowDown' ? 'tiltDown' : undefined

/** What the arrows do to the camera: with Mod they pan, and go on when held. */
function arrowKey(event: KeyboardEvent): KeyAction | undefined {
  if (event.altKey) return
  if (event.metaKey || event.ctrlKey) return event.shiftKey ? undefined : panAction(event)
  if (event.repeat) return
  return event.shiftKey ? tiltAction(event) : arrowAction(event)
}

/** A slider keeps its arrows. */
const ownsArrows = ({ target }: Event) =>
  target instanceof Element && !!target.closest('input, [role=slider]')

/** Mod and the arrows pan the camera: along the screen, and away or toward along the floor. */
const panAction = (event: KeyboardEvent): KeyAction | undefined =>
  ownsArrows(event)
    ? undefined
    : (
        {
          ArrowLeft: 'panLeft',
          ArrowRight: 'panRight',
          ArrowUp: 'panAway',
          ArrowDown: 'panToward',
        } as const
      )[event.key as 'ArrowLeft']

/** The arrows turn the camera about what it looks at (left, right) and bring it closer or further (up, down). */
const arrowAction = (event: KeyboardEvent): KeyAction | undefined =>
  ownsArrows(event)
    ? undefined
    : (
        {
          ArrowLeft: 'turnLeft',
          ArrowRight: 'turnRight',
          ArrowUp: 'dollyIn',
          ArrowDown: 'dollyOut',
        } as const
      )[event.key as 'ArrowLeft']

/**
 * Some layouts need Alt or AltGr for a bracket. A stray one must not load another file while a
 * keyboard is played.
 */
function bracketAction(event: KeyboardEvent, keyboardSelected: boolean): KeyAction | undefined {
  if (keyboardSelected) return
  return event.key === '[' ? 'previous' : event.key === ']' ? 'next' : undefined
}

/** `D` without Shift is Caps Lock, and a layout without Latin letters has d on that key. */
function letterAction(event: KeyboardEvent): KeyAction | undefined {
  return Object.entries(letters).find(([letter]) => isLetter(event, letter))?.[1]
}

const isLetter = (event: KeyboardEvent, letter: string) =>
  event.key.toLowerCase() === letter ||
  (event.code === `Key${letter.toUpperCase()}` && !/^[a-z]$/i.test(event.key))
