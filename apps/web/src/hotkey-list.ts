// Every key and gesture of the app, for the table of the hotkeys. `Mod` is ⌘ or Ctrl, by the
// platform (see hotkeys.ts). The keys themselves are in keys.ts, Instruments.svelte and the 3D
// view: keep this in step when one of them changes.

export interface HotkeyRow {
  /** The ways to do it: each is a combination, as `Mod+Z`. */
  keys: string[]
  what: string
}

export interface HotkeyGroup {
  title: string
  rows: HotkeyRow[]
}

export const HOTKEYS: HotkeyGroup[] = [
  {
    title: 'Run',
    rows: [
      { keys: ['Space', 'Shift+Enter'], what: 'Play or stop' },
      { keys: ['Mod+Enter'], what: 'Apply the typed code, or run again' },
      { keys: ['A'], what: 'Autopilot, the camera films by itself' },
      { keys: ['X'], what: 'Flow FX, signals run along the links' },
      { keys: ['B'], what: 'Bypass the selected nodes' },
      { keys: ['M'], what: 'Mute the selected nodes' },
      { keys: ['S'], what: 'Solo the selected nodes' },
      { keys: ['N'], what: 'Scenario panel' },
      { keys: ['R'], what: 'Record the sound (FLAC), again to save the file' },
      { keys: ['Shift+R'], what: 'Record the 3D view and the sound (video), again to save' },
    ],
  },
  {
    title: 'Mouse & Camera',
    rows: [
      { keys: ['Right click', 'Alt'], what: 'Menu of the hexagon, held down' },
      {
        keys: ['Arrows', 'Enter', 'Space'],
        what: 'In that menu: go to the cell in that direction, choose it',
      },
      {
        keys: ['Tab', 'Shift+Tab'],
        what: 'Select the next or previous node and bring it into sight',
      },
      { keys: ['Shift+Scroll'], what: 'A floor up or down' },
      { keys: ['Scroll'], what: 'Zoom' },
      { keys: ['Shift+Drag'], what: 'Turn and tilt the camera' },
      { keys: ['Shift+Up', 'Shift+Down'], what: 'Tilt the camera' },
      { keys: ['Mod+Arrows'], what: 'Move the camera along the screen and the floor' },
      { keys: ['Left', 'Right'], what: 'Turn the camera about what it looks at' },
      { keys: ['Up', 'Down'], what: 'Camera closer or further' },
      { keys: ['Shift+Click'], what: 'Add to the selection' },
      { keys: ['Mod+Shift+Click'], what: 'Select the group' },
    ],
  },
  {
    title: 'File',
    rows: [{ keys: ['[', ']'], what: 'Previous or next example, or local file' }],
  },
  {
    title: 'Edit',
    rows: [
      { keys: ['Mod+Z'], what: 'Undo' },
      { keys: ['Mod+S'], what: 'Write the values of the selected nodes, or all, into the code' },
      { keys: ['Mod+C'], what: 'Copy the selected nodes as code' },
      { keys: ['Mod+V'], what: 'Paste' },
      { keys: ['Delete', 'Backspace'], what: 'Delete the selected node or cable' },
      { keys: ['+', '-'], what: 'Move the selected nodes a floor up or down' },
      { keys: ['Esc'], what: 'Show or hide the editor' },
      { keys: ['Shift+Esc'], what: 'Go into the code' },
    ],
  },
  {
    title: 'View',
    rows: [
      { keys: ['F'], what: 'Fullscreen' },
      { keys: ['T'], what: 'Next theme' },
      { keys: ['C'], what: 'Collapse the composite nodes' },
      {
        keys: ['L'],
        what: 'Labels (@label)',
      },
      { keys: ['G'], what: 'Grid' },
      { keys: ['D'], what: 'Debug, the technical boxes' },
      { keys: ['W'], what: 'Wireframe' },
      { keys: ['O'], what: 'Balls' },
    ],
  },
  {
    title: 'Playing',
    rows: [
      { keys: ['A–L'], what: 'Notes of the selected keyboard' },
      { keys: ['Z', 'X'], what: 'Octave down or up' },
      { keys: ['Shift'], what: 'Hold the notes that are let go (Caps Lock too)' },
    ],
  },
  {
    title: 'Scenario recording',
    rows: [
      { keys: ['E'], what: 'Write the camera' },
      { keys: ['Shift+E'], what: 'Write the camera, as a flight of 3 s' },
      { keys: ['P'], what: 'Write a screenshot' },
    ],
  },
  {
    title: 'Help',
    rows: [{ keys: ['?'], what: 'Show or hide these hotkeys' }],
  },
]
