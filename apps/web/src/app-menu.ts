// The lines of the menu of the hexagon: what is in it, and what each line does. The page says
// what is true now (`MenuState`) and what can be done (`MenuActions`); this says what to show.

import {
  compositeTypes,
  eventTypes,
  nodeTypes,
  type CompositeType,
  type EventType,
  type NodeType,
} from '@wada-wada/graph'
import { categoryNames, categoryOf, type CategoryName, type ThemeName } from '@wada-wada/ui-3d'
import type { MenuItem } from './menu-item.ts'
import { hotkey } from './hotkeys.ts'
import { FRAME_RATES, shapeNames, type FrameRate, type Shape } from './capture.ts'
import { RENDER_SECONDS, type RenderSeconds } from './preferences.ts'

/** What a MIDI file may be told to keep of its notes: the menu goes through these. */
export const FIDELITIES = [1, 0.95, 0.9, 0.8]

/** The on and off lines of the menu, by the name of what they switch. */
export type Flag =
  | 'names'
  | 'types'
  | 'labels'
  | 'grid'
  | 'technical'
  | 'wireframe'
  | 'info'
  | 'showStereo'
  | 'showHistory'
  | 'showWave'
  | 'showSpectrum'
  | 'showLoudness'
  | 'showMidi'
  | 'showFps'
  | 'autopilot'
  | 'flowFx'
  | 'recorder'
  | 'offline'
  | 'autopilotSelects'
  | 'showAgent'
  | 'exclusiveSolo'
  | 'agentSilent'
  | 'diagnose'
  | 'fadeOut'
  | 'antialias'
  | 'editing'
  | 'pen'

/** What is true now: read when the menu is made, so that it is made again when this changes. */
export interface MenuState {
  flags: Record<Flag, boolean>
  fullscreen: boolean
  /** The nodes are folded into their groups. */
  folded: boolean
  theme: ThemeName
  themeNames: readonly ThemeName[]
  midiFidelity: number
  /** The shape of the picture of a video recording. */
  shape: Shape
  /** The frames a second of a video recording. */
  videoFps: FrameRate
  /** How long a render of a video lasts when the scenario has no length. */
  renderSeconds: RenderSeconds
  /** Names of the examples, with their folders: `dev/a`. */
  examples: readonly string[]
  /** The example that is open. */
  example: string | undefined
  slots: readonly { n: number; filename: string }[]
  /** The slot that is open. */
  slot: number | undefined
  playing: boolean
  bypassState: 'on' | 'off' | 'mixed' | undefined
  muteState: 'on' | 'off' | 'mixed' | undefined
  soloState: 'on' | 'off' | 'mixed' | undefined
  canUndo: boolean
  canRemove: boolean
  /** Nodes are selected, to move to another floor. */
  canMove: boolean
  canOptimize: boolean
}

/** What the lines can do. Each of them is a function of the page that does it. */
export interface MenuActions {
  create: () => void
  openFile: () => void
  save: () => void
  share: () => void
  openSlot: (n: number) => void
  deleteSlot: (n: number) => void
  pick: (example: string) => void
  toggleRun: () => void
  scenario: () => void
  recordAudio: () => void
  recordVideo: () => void
  setShape: (shape: Shape) => void
  setVideoFps: (fps: FrameRate) => void
  setRenderSeconds: (seconds: RenderSeconds) => void
  /** Renders a video of the patch, offline. */
  render: () => void
  bypass: () => void
  mute: () => void
  solo: () => void
  undo: () => void
  saveParams: () => void
  remove: () => void
  floor: (by: 1 | -1) => void
  resetLayout: () => void
  optimizeLayout: () => void
  toggleFullscreen: () => void
  resetView: () => void
  toggleFold: () => void
  toggle: (flag: Flag) => void
  setTheme: (theme: ThemeName) => void
  setFidelity: (value: number) => void
  hotkeys: () => void
  securityPolicy: () => void
  github: () => void
}

type Folder = Extract<MenuItem, { kind: 'menu' }>

/** The examples as menus: a folder is a menu, and the files in it are its choices. */
export function exampleItems(
  examples: readonly string[],
  current: string | undefined,
  pick: (example: string) => void,
): MenuItem[] {
  const root: MenuItem[] = []
  const folders = new Map<string, Folder>()
  for (const id of examples) {
    const parts = id.split('/')
    let into = root
    for (const [i, part] of parts.slice(0, -1).entries()) {
      const path = parts.slice(0, i + 1).join('/')
      let folder = folders.get(path)
      if (!folder) {
        folder = { kind: 'menu', label: part, items: [] }
        folders.set(path, folder)
        into.push(folder)
      }
      into = folder.items
    }
    into.push({
      kind: 'choice',
      label: parts.at(-1)!,
      id,
      active: id === current,
      run: () => pick(id),
    })
  }
  // the folders on top
  const sort = (items: MenuItem[]) => {
    items.sort((x, y) => Number(y.kind === 'menu') - Number(x.kind === 'menu'))
    for (const item of items) if (item.kind === 'menu') sort(item.items)
  }
  sort(root)
  return root
}

/** A line that switches a flag. */
function check(s: MenuState, a: MenuActions, flag: Flag, label: string, hint?: string): MenuItem {
  return {
    kind: 'check',
    label,
    ...(hint ? { hint } : {}),
    checked: s.flags[flag],
    run: () => a.toggle(flag),
  }
}

function fileMenu(a: MenuActions): MenuItem {
  return {
    kind: 'menu',
    label: 'File',
    items: [
      { kind: 'action', label: 'New file', run: a.create },
      { kind: 'action', label: 'Open file', run: a.openFile },
      { kind: 'action', label: 'Save file', run: a.save },
      { kind: 'rule' },
      { kind: 'action', label: 'Share', run: a.share },
    ],
  }
}

function localMenu(s: MenuState, a: MenuActions): MenuItem {
  return {
    kind: 'menu',
    label: 'Local',
    hint: hotkey('[', ']'),
    items: [
      ...(s.slots.length
        ? s.slots.map(({ n, filename }) => ({
            kind: 'choice' as const,
            label: `#${n} ${filename}`,
            active: n === s.slot,
            run: () => a.openSlot(n),
          }))
        : [{ kind: 'heading' as const, label: 'Nothing kept yet' }]),
      { kind: 'rule' },
      {
        kind: 'menu',
        label: 'Delete',
        items: s.slots.length
          ? s.slots.map(({ n, filename }) => ({
              kind: 'action' as const,
              label: `#${n} ${filename}`,
              // the menu stays, to delete the next
              keep: true,
              run: () => a.deleteSlot(n),
            }))
          : [{ kind: 'heading' as const, label: 'Nothing to delete' }],
      },
    ],
  }
}

function runMenu(s: MenuState, a: MenuActions): MenuItem {
  return {
    kind: 'menu',
    label: 'Run',
    items: [
      {
        kind: 'action',
        label: s.playing ? 'Stop' : 'Play',
        hint: hotkey('Space', 'Shift+Enter'),
        run: a.toggleRun,
      },
      check(s, a, 'flowFx', 'Flow FX', 'X'),
      check(s, a, 'autopilot', 'Play autopilot', 'A'),
      check(s, a, 'autopilotSelects', 'Autopilot selects nodes'),
      { kind: 'rule' },
      {
        kind: 'check',
        label: 'Bypass',
        hint: 'B',
        checked: s.bypassState === 'on',
        disabled: !s.bypassState,
        run: a.bypass,
      },
      {
        kind: 'check',
        label: 'Mute',
        hint: 'M',
        checked: s.muteState === 'on',
        disabled: !s.muteState,
        run: a.mute,
      },
      {
        kind: 'check',
        label: 'Solo',
        hint: 'S',
        checked: s.soloState === 'on',
        disabled: !s.soloState,
        run: a.solo,
      },
      check(s, a, 'exclusiveSolo', 'Exclusive solo'),
      { kind: 'rule' },
      { kind: 'action', label: 'Scenario', hint: 'N', run: a.scenario },
      { kind: 'rule' },
      { kind: 'action', label: 'Render video', run: a.render },
      check(s, a, 'recorder', 'Script recorders'),
      check(s, a, 'offline', 'Offline recording'),
      { kind: 'action', label: 'Record sound', hint: 'R', run: a.recordAudio },
      { kind: 'action', label: 'Record video', hint: hotkey('Shift+R'), run: a.recordVideo },
    ],
  }
}

function editMenu(s: MenuState, a: MenuActions): MenuItem {
  return {
    kind: 'menu',
    label: 'Edit',
    items: [
      {
        kind: 'action',
        label: 'Undo',
        hint: hotkey('Mod+Z'),
        disabled: !s.canUndo,
        run: a.undo,
      },
      { kind: 'rule' },
      { kind: 'action', label: 'Save parameters', hint: hotkey('Mod+S'), run: a.saveParams },
      check(s, a, 'pen', 'Parameter editing'),
      { kind: 'rule' },
      // the clipboard events of the browser do these, and there is nothing to click for them
      { kind: 'info', label: 'Copy', hint: hotkey('Mod+C') },
      { kind: 'info', label: 'Paste', hint: hotkey('Mod+V') },
      {
        kind: 'action',
        label: 'Delete',
        hint: hotkey('Delete'),
        disabled: !s.canRemove,
        run: a.remove,
      },
      {
        kind: 'action',
        label: 'Floor up',
        hint: '+',
        disabled: !s.canMove,
        run: () => a.floor(1),
      },
      {
        kind: 'action',
        label: 'Floor down',
        hint: '-',
        disabled: !s.canMove,
        run: () => a.floor(-1),
      },
      { kind: 'rule' },
      { kind: 'action', label: 'Reset layout', run: a.resetLayout },
      {
        kind: 'action',
        label: 'Optimize layout',
        disabled: !s.canOptimize,
        run: a.optimizeLayout,
      },
    ],
  }
}

function viewMenu(s: MenuState, a: MenuActions): MenuItem {
  return {
    kind: 'menu',
    label: 'View',
    items: [
      check(s, a, 'editing', 'Editor', 'Esc'),
      {
        kind: 'check',
        label: 'Fullscreen',
        hint: 'F',
        checked: s.fullscreen,
        run: a.toggleFullscreen,
      },
      {
        kind: 'menu',
        label: 'Theme',
        hint: 'T',
        items: s.themeNames.map((id) => ({
          kind: 'choice' as const,
          label: id,
          active: id === s.theme,
          keep: true,
          run: () => a.setTheme(id),
        })),
      },
      check(s, a, 'technical', 'Debug', 'D'),
      { kind: 'action', label: 'Reset view', run: a.resetView },
      { kind: 'rule' },
      {
        kind: 'check',
        label: 'Collapsed',
        hint: 'C',
        checked: s.folded,
        run: a.toggleFold,
      },
      check(s, a, 'names', 'Names'),
      check(s, a, 'types', 'Types'),
      check(s, a, 'labels', 'Labels', 'L'),
      check(s, a, 'grid', 'Grid', 'G'),
      // keep for debug: Balls (B) and Facing ports (P), which are not flags of the menu now
      check(s, a, 'wireframe', 'Wireframe', 'W'),
      { kind: 'rule' },
      check(s, a, 'info', 'Info'),
      check(s, a, 'showStereo', 'Stereo'),
      check(s, a, 'showHistory', 'History'),
      check(s, a, 'showWave', 'Wave'),
      check(s, a, 'showSpectrum', 'Spectrum'),
      check(s, a, 'showLoudness', 'Loudness'),
      check(s, a, 'showMidi', 'MIDI'),
      check(s, a, 'showFps', 'FPS'),
      { kind: 'rule' },
      check(s, a, 'showAgent', 'Agent session'),
    ],
  }
}

function settingsMenu(s: MenuState, a: MenuActions): MenuItem {
  return {
    kind: 'menu',
    label: 'Settings',
    items: [
      check(s, a, 'antialias', 'Anti-aliasing'),
      { kind: 'rule' },
      {
        kind: 'menu',
        label: 'MIDI import keeps',
        items: FIDELITIES.map((value) => ({
          kind: 'choice' as const,
          label: `${Math.round(value * 100)}% of the notes`,
          active: value === s.midiFidelity,
          keep: true,
          run: () => a.setFidelity(value),
        })),
      },
      {
        kind: 'menu',
        label: 'Recording',
        items: [
          ...shapeNames.map((id) => ({
            kind: 'choice' as const,
            label: id,
            active: id === s.shape,
            keep: true,
            run: () => a.setShape(id),
          })),
          { kind: 'rule' as const },
          ...FRAME_RATES.map((rate) => ({
            kind: 'choice' as const,
            label: `${rate} fps`,
            active: rate === s.videoFps,
            keep: true,
            run: () => a.setVideoFps(rate),
          })),
          { kind: 'rule' as const },
          ...RENDER_SECONDS.map((seconds) => ({
            kind: 'choice' as const,
            label: `Render ${seconds} s`,
            active: seconds === s.renderSeconds,
            keep: true,
            run: () => a.setRenderSeconds(seconds),
          })),
          { kind: 'rule' as const },
          check(s, a, 'fadeOut', 'Fade out'),
          check(s, a, 'diagnose', 'Frame statistics'),
        ],
      },
      check(s, a, 'agentSilent', 'Silent agent'),
      { kind: 'action', label: 'Security policy', run: a.securityPolicy },
    ],
  }
}

/** The lines of the menu of the hexagon. */
export function appMenu(s: MenuState, a: MenuActions): MenuItem[] {
  return [
    fileMenu(a),
    localMenu(s, a),
    {
      kind: 'menu',
      label: 'Examples',
      hint: hotkey('[', ']'),
      items: exampleItems(s.examples, s.example, a.pick),
    },
    { kind: 'rule' },
    runMenu(s, a),
    editMenu(s, a),
    viewMenu(s, a),
    settingsMenu(s, a),
    { kind: 'rule' },
    { kind: 'action', label: 'Hotkeys', hint: '?', run: a.hotkeys },
    { kind: 'action', label: 'GitHub', run: a.github },
  ]
}

/** The sub-menus of the menu of the add button, in order: the categories of the view. */
const GROUP_TITLES: Partial<Record<CategoryName, string>> = {
  source: 'Sources',
  effect: 'Effects',
  misc: 'Routing',
  instrument: 'Instruments',
  // what can be added of it is a stream out
  destination: 'Routing',
}
/** The types that are not in a sub-menu, but on the menu itself. */
const ROOT_TYPES = new Set<string>(['Tip', 'Info', 'AnalyserNode'])
/** What is loaded from a URL: a sub-menu of its own, after the categories. */
const PLUGIN_TYPES = new Set<string>(['Jig', 'Wam'])
const addable = [...nodeTypes, ...eventTypes, ...compositeTypes]
/** The category of the menu: a worklet is made to process sound, so it is an effect, though the view has it as misc. */
const groupOf = (type: string): CategoryName =>
  type === 'AudioWorkletNode' ? 'effect' : categoryOf(type)
const menuGroups: Record<string, (NodeType | EventType | CompositeType)[]> = {}
for (const category of categoryNames) {
  const title = GROUP_TITLES[category]
  if (!title) continue
  for (const type of addable)
    if (groupOf(type) === category && !ROOT_TYPES.has(type) && !PLUGIN_TYPES.has(type))
      (menuGroups[title] ??= []).push(type)
}
// the plugins are a menu of their own, right after the effects
const plugins = addable.filter((type) => PLUGIN_TYPES.has(type))
const grouped = Object.entries(menuGroups).flatMap(([title, types]) =>
  title === 'Effects'
    ? [[title, types] as const, ['Plugins', plugins] as const]
    : [[title, types] as const],
)
const rootTypes = addable.filter((type) => ROOT_TYPES.has(type))
const labelOf = (type: string) => type.replace(/Node$/, '')

const byLabel = (types: readonly (NodeType | EventType | CompositeType)[]) =>
  types.toSorted((x, y) => labelOf(x).localeCompare(labelOf(y)))

/** The lines of the menu of the add button: the node types that can be added. */
export function addMenu(add: (type: NodeType | EventType | CompositeType) => void): MenuItem[] {
  const line = (type: NodeType | EventType | CompositeType): MenuItem => ({
    kind: 'action',
    label: labelOf(type),
    run: () => add(type),
  })
  return [
    ...grouped.map(([label, types]): MenuItem => ({
      kind: 'menu',
      label,
      items: byLabel(types).map(line),
    })),
    ...(rootTypes.length ? [{ kind: 'rule' as const }, ...byLabel(rootTypes).map(line)] : []),
  ]
}

/** What is told after a type was added: the node is not done by the lines that add it. */
const ADD_NOTES: Partial<Record<string, string>> = {
  AudioBufferSourceNode: 'Code needed: set buffer',
  MediaElementAudioSourceNode: 'Code needed: set src',
  AudioWorkletNode: 'Code needed: blob source',
  Jig: 'Commented out, needs URL',
  Wam: 'Commented out, needs URL',
}
export const addNote = (type: string) => ADD_NOTES[type]
