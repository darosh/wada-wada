<script lang="ts">
  import {
    bypassable,
    eventTypes,
    findAt,
    isEventNode,
    mixable,
    mixMarks,
    soloToggled,
    stateIn,
    toggled,
    cablesBehind,
    collapseGraph,
    classLabels,
    compositeTypes,
    type CompositeType,
    constructorProps,
    fileLabel,
    nodeTypes,
    paramEditing,
    sliderEdit,
    propEditing,
    readMeta,
    tipsOf,
    infoNodes,
    removalReason,
    sourcesOf,
    wiringReason,
    type Edit,
    type EventType,
    type NodeType,
  } from '@wada-wada/graph'
  import { scopeId, type ScopeTarget } from '@wada-wada/sandbox'
  import { SHAPES, type FrameRate, type Mode, type Shape } from './capture.ts'
  import { Recording } from './recording.svelte.ts'
  import { NameFlash } from './name-flash.svelte.ts'
  import { recall, remember } from './preferences.ts'
  import {
    SLOT_LIMIT,
    isPristine,
    listSlots,
    moveLegacy,
    nextSlot,
    readSlot,
    removeSlot,
    slotHash,
    slotOfHash,
    writeSlot,
    type Origin,
  } from './slots.ts'
  import { themeNames, themeOf, type ThemeName } from '@wada-wada/ui-3d'
  import { createVoices, holds } from './voices.ts'
  import { onDestroy, onMount, tick, untrack } from 'svelte'
  import { AUTO_RUN, REPOSITORY } from './config.ts'
  import Editor from './Editor.svelte'
  import type { Editor as GraphEditor } from './edits.ts'
  import Hud from './Hud.svelte'
  import { hudFit, hudWidth, scopesWidth } from './hud-fit.ts'
  import HexMenu from './HexMenu.svelte'
  import { hotkey } from './hotkeys.ts'
  import { refreshState } from './refresh-state.svelte.ts'
  import { addMenu, appMenu, type Flag, type MenuActions } from './app-menu.ts'
  import DeviceMenus from './DeviceMenus.svelte'
  import { Devices } from './devices.svelte.ts'
  import { DropImport } from './drop-import.svelte.ts'
  import Info from './Info.svelte'
  import Optimizer from './Optimizer.svelte'
  import ScenarioDock from './ScenarioDock.svelte'
  import { HudWake } from './hud-wake.svelte.ts'
  import { cursorless, holdLast, idleMark, scopePlace } from './screen-effects.svelte.ts'
  import { Recorder } from './scenario/recorder.ts'
  import { LayoutSearch } from './layout-search.svelte.ts'
  import Scopes from './Scopes.svelte'
  import { examplesByName } from './examples.ts'
  import fresh from './example-new.js?raw'
  import Instruments from './Instruments.svelte'
  import MidiInputs from './MidiInputs.svelte'
  import { downloadText, toggleFullscreen } from './browser.ts'
  import { openScriptLink, shareScript } from './script-link.ts'
  import { createClipboard } from './clipboard.ts'
  import { lockedValues } from './locked-values.ts'
  import { shownGraph } from './shown-graph'
  import { createNotePlayer, scheduleNotes } from './note-player.ts'
  import { createNoteLog } from './notelog.ts'
  import Loader from './Loader.svelte'
  import ImportCard from './midi-import/ImportCard.svelte'
  import AgentSession from './AgentSession.svelte'
  import HotkeysPanel from './HotkeysPanel.svelte'
  import SecurityLayer from './SecurityLayer.svelte'
  import WamLayer from './WamLayer.svelte'
  import { isRunKey, keyAction, isUndoKey, isApplyKey, isFocusEditorKey } from './keys.ts'
  import { installAgent } from './agent/index.ts'
  import { isInMeta } from './apply.ts'
  import { variableParams } from './live-params.ts'
  import { rangeOfParam } from './slider-range.ts'
  import { Session } from './session.svelte.ts'
  import { Workspace } from './workspace.svelte.ts'
  import View3d from './View3d.svelte'

  // loaded before the app is mounted
  const { examples, filenames } = examplesByName()

  /** The example that the address asks for: `#bach`. */
  const wanted = () => decodeURIComponent(location.hash.slice(1))
  /** The example of an address without one. */
  const home =
    ('formant' in examples ? 'formant' : undefined) ??
    Object.keys(examples).find((n) => !/^(play|seq)-/.test(n)) ??
    Object.keys(examples)[0]
  const first = (wanted() in examples ? wanted() : undefined) ?? home

  /** What tells a slot that nothing was changed in it. */
  const words = { example: (n: string) => examples[n], fresh }
  /** A script of the time before slots is a slot now. */
  const moved = moveLegacy()
  /** The slot that the address asks for: `#local-3`. */
  const wantedSlot = slotOfHash(wanted())
  const restored = wantedSlot === undefined ? undefined : readSlot(wantedSlot)
  // slots that nothing was changed in are not worth their numbers, and are not shown
  for (const n of listSlots()) {
    const found = n === wantedSlot ? undefined : readSlot(n)
    if (found && isPristine(found, words)) removeSlot(n)
  }
  /** Something to say once the page is there. */
  const hello =
    wantedSlot !== undefined && !restored
      ? `Local #${wantedSlot} is not in this browser`
      : moved !== undefined
        ? `Your last edit is kept as Local #${moved}`
        : ''
  if (wantedSlot !== undefined && !restored) address()

  const session = new Session()
  // A hot update makes a new session, and nothing else would end the sandbox of this one.
  import.meta.hot?.dispose(() => session.dispose())
  let name = $state(restored ? '' : (first ?? ''))
  /** The number of the slot that the code is kept in, or none while it is an example. */
  let slot = $state<number | undefined>(restored ? wantedSlot : undefined)
  /** What the slot keeps now, and where it began. */
  let stored = restored?.code
  let origin: Origin = restored?.origin ?? 'new'
  const initial = restored
    ? restored.code
    : first
      ? examples[first]!
      : 'const ctx = new AudioContext();\nconst osc = new OscillatorNode(ctx);\nosc.connect(ctx.destination);\nosc.start();\n'
  /** The code as it was loaded: only a difference from it is an edit. */
  let pristine = initial
  /** What the user chose of the 3D view on an earlier visit. */
  const kept = recall(themeNames)
  const workspace = new Workspace(session, initial, kept.pen)
  let generation = $state(0)
  /** The 3D view is laying out the boxes. */
  let laying = $state(false)
  let filename = $state(restored ? restored.filename : first ? filenames[first]! : 'new.js')
  /** What the user calls the file: its `/// name` line when it has one, else where it came from. */
  const shownName = $derived(fileLabel(workspace.code) ?? filename)
  const flashed = new NameFlash()
  const flash = () => flashed.show(slot !== undefined ? `local #${slot}: ${shownName}` : shownName)
  /** The slots that are kept, for the menu. */
  let slotList = $state.raw<{ n: number; filename: string }[]>([])
  function refreshSlots() {
    slotList = listSlots().flatMap((n) => {
      const found = readSlot(n)
      return found ? [{ n, filename: fileLabel(found.code) ?? found.filename }] : []
    })
  }
  refreshSlots()

  /** What is told in the corner: for 2 seconds at least, and until the user does something. */
  let notice = $state('')
  let noticeTimer: ReturnType<typeof setTimeout> | undefined
  let noticeAge: 'new' | 'armed' | 'old' = 'new'
  let noticeTouched = false
  /** The tempo of a transport of the code, while it runs. The number in the code is where it starts. */
  function tempo(node: string, value: number) {
    const found = session.live[node]?.transport
    if (found) session.transport(found.id, 'tempo', value)
  }

  function say(text: string) {
    clearTimeout(noticeTimer)
    notice = text
    noticeAge = 'new'
    noticeTouched = false
    // the click or key that caused the message is not the user's answer to it
    setTimeout(() => noticeAge === 'new' && (noticeAge = 'armed'))
    noticeTimer = setTimeout(() => {
      noticeAge = 'old'
      if (noticeTouched) notice = ''
    }, 2000)
  }
  /** Any key or press of the pointer. */
  function touch() {
    if (!notice || noticeAge === 'new') return
    if (noticeAge === 'old') notice = ''
    else noticeTouched = true
  }
  /** The code is over the 3D view, which shows through it. */
  let editing = $state(false)
  let editorView = $state<Editor>()
  /** The 3D view draws each node in a ball. */
  let balls = $state(kept.balls ?? false)
  /** The 3D view shows the triangles of its meshes. */
  let wireframe = $state(false)
  let technical = $state(false)
  /** The 3D view shows its honeycomb. */
  let grid = $state(kept.grid ?? true)
  /** The connection points of the 3D view face their peer as the camera turns. */
  /** The colours of the 3D view. */
  let theme = $state<ThemeName>((kept.theme as ThemeName | undefined) ?? 'neon')
  /** Every node shows its name, or its type: the selected one and the one under the pointer always do. */
  let names = $state(kept.names ?? false)
  let types = $state(kept.types ?? false)
  /** Classes of the code show their `@label`, in place of the rotating sign. */
  let labels = $state(kept.labels ?? false)
  const classNames = $derived(classLabels(workspace.code))
  /** The panel of the selected node, and the pictures of its signal along the bottom. */
  let info = $state(kept.info ?? false)
  let showWave = $state(kept.wave ?? true)
  let showHistory = $state(kept.history ?? true)
  let showSpectrum = $state(kept.spectrum ?? true)
  let showStereo = $state(kept.stereo ?? true)
  let showLoudness = $state(kept.loudness ?? true)
  let showMidi = $state(kept.midi ?? true)
  /** The frame rate is shown in the corner. */
  let showFps = $state(kept.fps ?? false)
  /** The camera films the patch by itself while it plays. */
  let autopilot = $state(kept.autopilot ?? false)
  /** The signal dots run along the links. */
  let flowFx = $state(kept.flowFx ?? false)
  let autopilotSelects = $state(kept.autopilotSelects ?? true)
  let exclusiveSolo = $state(kept.exclusiveSolo ?? true)
  let agentSilent = $state(kept.silentAgent ?? true)
  /** The graph of the frames is drawn in a video recording. */
  let diagnose = $state(kept.diagnose ?? false)
  /** How much of the notes of a dropped MIDI file must stay. */
  let midiFidelity = $state(kept.midiFidelity ?? 0.95)
  /** The shape of the picture of a video recording. */
  let shape = $state<Shape>(kept.shape ?? '16:9')
  /** The frames a second of a video recording. */
  let videoFps = $state<FrameRate>(kept.videoFps ?? 30)
  let agentBusy = $state(0)
  /** The list of what the agent did in its latest session. */
  let showAgent = $state(false)
  let showHotkeys = $state(false)
  $effect(() => {
    // typing, or a change made in 3D: kept in a slot for the next visit
    const now = workspace.code
    untrack(() => {
      if (slot === undefined) {
        if (now === pristine) return
        // the first change of an example, or of a new file that was not kept yet
        const next = nextSlot()
        const from: Origin = name ? { example: name } : 'new'
        if (!writeSlot(next, { code: now, filename, origin: from })) {
          say('Not kept: the browser has no room for it, or does not allow it')
          return
        }
        const was = name
        slot = next
        stored = now
        origin = from
        name = ''
        address(slotHash(next))
        refreshSlots()
        say(`${was ? `Example ${was} changed: s` : 'S'}aved as Local #${next}${overLimit()}`)
      } else if (now !== stored) {
        if (writeSlot(slot, { code: now, filename, origin })) stored = now
        else say(`Not kept: the browser has no room for Local #${slot}`)
      }
    })
  })
  $effect(() =>
    remember({
      names,
      types,
      labels,
      balls,
      grid,
      theme,
      info,
      wave: showWave,
      history: showHistory,
      spectrum: showSpectrum,
      stereo: showStereo,
      loudness: showLoudness,
      midi: showMidi,
      fps: showFps,
      autopilot,
      flowFx,
      autopilotSelects,
      exclusiveSolo,
      silentAgent: agentSilent,
      diagnose,
      pen: workspace.pen,
      midiFidelity,
      shape,
      videoFps,
    }),
  )
  /** Why there is no 3D view. */
  let unavailable = $state('')
  /** The width of the code, in pixels, as the user dragged it, or as it is at first. */
  let screenWidth = $state(innerWidth)
  let screenHeight = $state(innerHeight)
  /** How high the facts of the selected node are, in the top right corner. */
  let infoHeight = $state(0)
  let panel = $state(Math.min(1024, Math.round(innerWidth / 3)))
  const recording = new Recording({
    source: {
      canvas: () => view3d?.canvas(),
      afterDraw: (call) => view3d?.afterDraw(call) ?? (() => {}),
      record: (action) => session.record(action),
      fps: () => videoFps,
      name: () => shownName,
    },
    playing: () => session.playing && !session.silent,
    shape: () => shape,
    fps: () => videoFps,
    setShape: (box) => view3d?.setShape(box),
  })
  onDestroy(() => recording.destroy())
  // a shape that is chosen while a take is armed is the one that it gets
  $effect(() => {
    void [shape, videoFps]
    recording.refit()
  })
  // a take that is looked at for how it was drawn has the graph of its frames in the picture
  $effect(() => view3d?.diagnose(recording.framed && diagnose))
  /** The left of the screen: the code, the frame rate. The hud gives up buttons to leave it room. */
  const leftEdge = $derived((editing ? panel : 0) + (showFps && !recording.framed ? 60 : 0))
  const hud = new HudWake()
  idleMark(() => !hud.awake && !menuOpen)
  let menuOpen = $state(false)
  let fullscreen = $state(!!document.fullscreenElement)
  let view3d = $state<View3d>()

  const devices = new Devices(session, workspace, (edit) => workspace.apply(edit))

  const button = refreshState(session, workspace)

  /** A node is watched at its output, a cable at the output it comes from. */
  const target = (id: string): ScopeTarget | undefined => {
    // a cable of the collapsed view is watched where the cable of the code comes from
    const edge = session.graph.edges.find((e) => e.id === (cablesOf(id)[0] ?? id))
    if (edge)
      return /event|tip/.test(edge.kind) ? undefined : { node: edge.from, output: edge.output }
    const node = session.graph.nodes.find((n) => n.id === id)
    // notes have no signal to look at, nor has a plugin that only sends them
    return node && !isEventNode(node) && !(node.midi && !node.outputs)
      ? { node: id, output: 0 }
      : undefined
  }
  // notes have no signal, but they can be looked at and removed
  const inspected = $derived(
    workspace.selected
      .slice(0, 1)
      .filter(
        (id) =>
          session.graph.nodes.some((n) => n.id === id) || shown.edges.some((e) => e.id === id),
      ),
  )
  /** Some picture of the signal is on. */
  const scoped = $derived(
    !recording.framed &&
      (showWave || showHistory || showSpectrum || showStereo || showLoudness || showMidi),
  )
  session.wanted = () =>
    scoped
      ? inspected
          .flatMap((id) => target(id) ?? [])
          .map((t) => ({ ...t, stereo: showStereo, loudness: showLoudness }))
      : []
  /** The node or link that the panel and the pictures are of. */
  const lead = $derived(workspace.selected.find((id) => inspected.includes(id)))
  /** The notes of the MIDI nodes, for the roll. */
  const noteLog = createNoteLog()
  /** The selected node is one that has notes to show. */
  const midiLead = $derived(
    showMidi &&
      lead !== undefined &&
      session.graph.nodes.some(
        (n) =>
          n.id === lead &&
          (!!n.midi?.out ||
            ['MidiIn', 'MidiOut', 'MidiMonitor', 'Keyboard', 'Pad', 'Instrument', 'Clip'].includes(
              n.type,
            )),
      )
      ? lead
      : undefined,
  )
  const leadAt = $derived(lead === undefined ? undefined : target(lead))
  const leadFresh = $derived(leadAt && session.playing ? session.scopes[scopeId(leadAt)] : null)
  const held = holdLast(
    () => lead,
    () => leadFresh,
    800,
  )
  const leadData = $derived(held.value)
  /** The pictures that are shown for the selected node. */
  const pictures = $derived({
    wave: showWave && !!leadData,
    history: showHistory && !!leadData,
    spectrum: showSpectrum && !!leadData,
    stereo: showStereo && !!leadData,
    loudness: showLoudness && !!leadData,
    midi: midiLead !== undefined,
  })
  /** The pictures at their full width keep their room: the buttons give way before they shrink. */
  const hudFits = $derived(
    hudFit(
      screenWidth - leftEdge,
      workspace.selected.length > 0,
      scoped && lead !== undefined && (leadData || midiLead) ? scopesWidth(pictures) : 0,
    ),
  )

  // while a run is under way, the graph on screen may be of the text before it
  const linked = $derived(session.ready && !button.edited)
  /** The text of a tip that is picked alone, for the user to type over: selected in the code. */
  const typeOver = $derived.by(() => {
    const [id, ...more] = workspace.selected
    const { source } =
      (id?.startsWith('tip:') && !more.length && tips.find((t) => t.id === id)) || {}
    if (!id || !source) return undefined
    // the text of a tip of the block is a string: inside its quotes, so typing keeps them
    const quoted = +!id.startsWith('tip:@')
    return { start: source.start + quoted, end: source.end - quoted }
  })
  const marks = $derived(
    workspace.selected.flatMap((id) =>
      id.startsWith('tip:')
        ? (tips.find((t) => t.id === id)?.source ?? [])
        : id.startsWith('info:')
          ? (infos.find((t) => t.id === id)?.source ?? [])
          : linked
            ? sourcesOf(shown, id)
            : [],
    ),
  )

  const block = $derived(readMeta(workspace.code))

  /** What `M` and `S` act on: the selected nodes, or all of them when nothing is selected. */
  const mixed = $derived.by(() => {
    const all = mixable(session.graph)
    return workspace.selected.length ? all.filter((id) => workspace.selected.includes(id)) : all
  })
  const muteState = $derived(mixed.length ? stateIn(session.muted, mixed) : undefined)
  /** What `B` acts on: the selected nodes that can be bypassed, or all of them. */
  const bypassing = $derived.by(() => {
    const all = bypassable(session.graph)
    return workspace.selected.length ? all.filter((id) => workspace.selected.includes(id)) : all
  })
  const bypassState = $derived(bypassing.length ? stateIn(session.bypassed, bypassing) : undefined)
  function bypass() {
    if (bypassState)
      session.setMix(session.muted, session.soloed, toggled(session.bypassed, bypassing))
  }
  /** With nothing selected it tells whether anything is soloed, and clears it. */
  const soloState = $derived.by(() => {
    if (!workspace.selected.length) return session.soloed.size ? ('mixed' as const) : undefined
    return mixed.length ? stateIn(session.soloed, mixed) : undefined
  })
  function mute() {
    if (muteState) session.setMix(toggled(session.muted, mixed), session.soloed)
  }
  function solo() {
    if (!soloState) return
    const next = workspace.selected.length
      ? soloToggled(session.soloed, mixed, exclusiveSolo)
      : new Set<string>()
    session.setMix(session.muted, next)
  }
  const marks3d = $derived(mixMarks(session.graph, session.muted, session.soloed, session.bypassed))

  /** The cells of the view: those of the collapsed view, else those of the view, else where they were. */
  const viewCells = $derived(
    workspace.folded
      ? { ...workspace.before, ...block.meta?.cells, ...block.meta?.collapsed }
      : block.meta?.cells,
  )
  /** The tips are always those of the text, as they need no run. */
  const tips = $derived(tipsOf(workspace.code))
  /** The infos are those of the tags in the text, with what the running code said. */
  const infos = $derived(infoNodes(workspace.code, session.says))
  const shown = $derived.by(() => {
    const { nodes } = session.graph
    // not before the graph is there: alone they would be laid out on a bare grid, under the loader
    const waiting = !!session.loading || (!session.ready && !nodes.length)
    return collapseGraph(
      shownGraph(
        session.graph,
        workspace.code,
        waiting ? [] : tips,
        workspace.deleted,
        waiting ? [] : infos,
      ),
      workspace.folded ? session.graph.nodes.filter((n) => n.members).map((n) => n.id) : [],
    )
  })
  $effect(() => {
    if (
      workspace.deleted.size &&
      ![...workspace.deleted].some((id) => session.graph.nodes.some((n) => n.id === id))
    )
      workspace.deleted = new Set()
  })
  const apply = (edit: Edit) => workspace.apply(edit)

  const search = new LayoutSearch({
    workspace,
    view: () => view3d,
    graph: () => shown,
    linked: () => linked,
    apply,
  })
  /** How long the panel stays after a search that ended well, in a build for the public. */
  const OPTIMIZED_STAYS = 2500
  // development keeps it, for looking at the numbers; an error is never taken away
  $effect(() => {
    if (!import.meta.env.PROD || !search.run?.done || search.run.error) return
    const timer = setTimeout(search.close, OPTIMIZED_STAYS)
    return () => clearTimeout(timer)
  })
  // another text is another graph, and the same one moved by hand is not what was searched
  $effect(() => {
    if (search.stale) search.cancel()
  })
  // it ends by itself: the best is kept
  $effect(() => {
    if (search.run?.done && !search.run.error) untrack(search.keep)
  })

  /** Adds a node, in the cell last clicked or the first free one to its right. */
  const addNode = (type: NodeType | EventType | CompositeType) => void workspace.addNode(type)
  $effect(() => workspace.place())
  const recorder = (workspace.journal = session.journal = new Recorder(workspace))
  $effect(() =>
    installAgent(workspace, {
      scenario: scenarios?.scenarioConsole(),
      silent: () => agentSilent,
      examples: () => Object.keys(examples),
      busy: (delta) => (agentBusy += delta),
      newFile: create,
    }),
  )
  $effect(() => {
    workspace.view = view3d
  })

  const { oncopy, onpaste } = createClipboard({
    session,
    workspace,
    view: () => view3d,
    edited: () => button.edited,
    apply,
  })

  /** A property is first tried on what plays: the browser knows what it takes. */
  async function setProp(edit: Extract<Edit, { type: 'setProp' }>) {
    workspace.refused = ''
    const document = workspace.code
    const { live } = propEditing(document, session.graph, edit.node, edit.prop)
    // the constructor takes some, which the browser can't try
    const reason = constructorProps.includes(edit.prop)
      ? undefined
      : await session.setProp(edit.node, edit.prop, edit.value, live)
    if (reason) workspace.refused = reason
    if (reason || workspace.code !== document) return false
    return apply(edit)
  }

  /** The variable of a Variable slider. */
  const variableOf = (id: string) => {
    const event = session.graph.nodes.find((n) => n.id === id)?.event
    return event?.kind === 'slider' ? event.variable : undefined
  }
  const paramNames = (id: string) => Object.keys(session.live[id]?.params ?? {})

  const editor = $derived<GraphEditor | undefined>(
    session.ready && !button.edited && session.source !== undefined
      ? {
          document: workspace.code,
          edit: (edit) => (edit.type === 'setProp' ? setProp(edit) : void apply(edit)),
          preview: (slider, name, chosen) => {
            const variable = variableOf(slider)
            if (variable !== undefined) {
              if (name !== 'value') return
              session.setVariable(variable, chosen)
              const version = { code: workspace.code, graph: session.graph }
              for (const { node, param } of variableParams(version, variable, paramNames))
                void session.setParam(node, param, chosen)
              return
            }
            // a Parameter slider tries its value on its target
            const { node, param, value } = sliderEdit(session.graph, {
              type: 'setParam',
              node: slider,
              param: name,
              value: chosen,
            })
            if (isInMeta(node)) return
            const { main, live } = paramEditing(workspace.code, session.graph, node, param)
            if (live) session.setParam(node, param, value)
            if (main) session.preview(main.start, value)
          },
        }
      : undefined,
  )

  const cablesOf = (id: string) => cablesBehind(session.graph, shown, id)
  /** The edit that the X in the corner makes: of the first selected node or cable. */
  const removal = $derived.by(() => {
    const [id] = workspace.selected
    if (id === undefined || !editor) return
    if (session.graph.nodes.some((n) => n.id === id)) return { type: 'delete', node: id } as const
    // a cable of the collapsed view is one of the code, if it is made of one
    const [cable, ...others] = cablesOf(id)
    if (cable !== undefined && !others.length) return { type: 'disconnect', edge: cable } as const
  })
  /** Why the selected cannot be removed, or empty. */
  const whyKept = $derived(
    !removal
      ? ''
      : !editor
        ? 'run the code first'
        : (removalReason(workspace.code, session.graph, removal) ?? ''),
  )
  const removable = $derived(!!removal && editor !== undefined && !whyKept)

  /**
   * Values chosen in 3D that are yet to be written. One drag can choose two, and
   * writing the first can add a line: the second then waits for the run after it.
   */
  let chosen: Extract<Edit, { type: 'setParam' }>[] = []
  function write() {
    while (editor && chosen.length) void editor.edit(chosen.shift()!)
  }
  $effect(() => {
    // typed text since then: what was chosen is for the text before it
    if (button.edited) chosen = []
    else if (editor) untrack(write)
  })

  /** The range that a Parameter slider takes from what it is connected to. */
  function rangeFor(from: string, to: string, param: string | undefined) {
    const isSlider = session.graph.nodes.some((n) => n.id === from && n.type === 'Slider')
    if (!isSlider || !param) return undefined
    return rangeOfParam(param, session.live[to]?.params[param])
  }

  /** The values of nodes in 3D that can't be changed, by node. */
  const locked = $derived(lockedValues(session, editor))

  /** The nodes that no cable can be drawn from or to, with why: say, a node made in a loop. */
  const unwired = $derived(
    editor
      ? Object.fromEntries(
          session.graph.nodes.flatMap(({ id }) => {
            const why = wiringReason(editor.document, session.graph, id)
            return why ? [[id, why]] : []
          }),
        )
      : {},
  )
  /** What the computer keyboard plays: the instruments of the selected keyboards of the graph. */
  const keyboards = $derived(
    workspace.selected.filter((id) =>
      session.graph.nodes.some((n) => n.id === id && n.event?.kind === 'keyboard'),
    ),
  )
  const player = createNotePlayer(session, noteLog, () => view3d)
  const { routed, playNote, releaseNote, glow } = player
  const scheduled = scheduleNotes(session, noteLog, player)
  $effect(() => {
    if (!session.playing) scheduled.flush()
  })

  /** The MIDI nodes: each plays the instruments it is connected to, selected or not. */
  const inputs = $derived(
    session.graph.nodes.flatMap(({ id, event }) =>
      event?.kind === 'midi'
        ? [{ id, channel: event.channel, device: event.device, names: routed(id) }]
        : [],
    ),
  )

  /** The notes held on keyboards of the 3D view. */
  const voices = createVoices(
    (name, note, velocity) => playNote(name, note, velocity),
    (voice) => releaseNote(voice),
  )
  /** What the keys of one keyboard play: its instruments. A gate takes no pitch and opens on any key. */
  const playedBy = routed

  /** A click in either view. `add` is with Shift. */
  function select(id: string | undefined, add = false) {
    if (!add) recorder.page({ do: 'select', node: id })
    // the text of a tip is only in the code: it is shown there
    if (id?.startsWith('tip:') && !add && !editing) {
      editing = true
      void tick().then(() => editorView?.focus())
    }
    workspace.selected = !id
      ? []
      : !add
        ? [id]
        : workspace.selected.includes(id)
          ? workspace.selected.filter((s) => s !== id)
          : [...workspace.selected, id]
  }

  /** Puts the name of the example or slot in the address, or takes it out. */
  function address(id?: string) {
    const next = id === undefined ? '' : `#${encodeURIComponent(id)}`
    if (location.hash !== next)
      history.replaceState(null, '', `${location.pathname}${location.search}${next}`)
  }

  /** What is added to a message when there are more slots than anyone looks after. */
  const overLimit = () =>
    slotList.length > SLOT_LIMIT
      ? `. More than ${SLOT_LIMIT} slots: delete some in Local, Delete`
      : ''

  /** Leaves the slot, and drops it when nothing was changed in it. */
  function leave() {
    if (slot !== undefined && stored !== undefined) {
      if (isPristine({ code: stored, filename, origin }, words)) removeSlot(slot)
    }
    slot = undefined
    stored = undefined
    refreshSlots()
  }

  function pick(example: string) {
    leave()
    name = example
    address(example)
    load(examples[example]!, filenames[example]!)
  }

  /** The code in a slot of its own, with a number that is new. */
  function begin(code: string, file: string, from: Origin, what: string) {
    leave()
    const n = nextSlot()
    if (!writeSlot(n, { code, filename: file, origin: from })) {
      name = ''
      address()
      load(code, file)
      say('Not kept: the browser has no room for it, or does not allow it')
      return
    }
    slot = n
    stored = code
    origin = from
    name = ''
    address(slotHash(n))
    refreshSlots()
    load(code, file)
    say(`${what} as Local #${n}${overLimit()}`)
  }

  /** A document of an oscillator, a gain and the output. */
  function create() {
    begin(fresh, 'new.js', 'new', 'New file')
  }

  function openSlot(n: number) {
    if (n === slot) return
    const found = readSlot(n)
    if (!found) {
      refreshSlots()
      say(`Local #${n} is not in this browser`)
      return
    }
    leave()
    slot = n
    stored = found.code
    origin = found.origin
    name = ''
    address(slotHash(n))
    load(found.code, found.filename)
    say(`Opened Local #${n}`)
  }

  function deleteSlot(n: number) {
    removeSlot(n)
    if (n === slot) {
      // its text is gone with it: the page goes back to where it begins
      slot = undefined
      stored = undefined
      if (home) pick(home)
      else begin(fresh, 'new.js', 'new', 'New file')
    }
    refreshSlots()
    say(`Deleted Local #${n}`)
  }

  /** Takes back the last change. */
  function undo() {
    // the editor keeps what was typed, and the changes made to its text
    if (editing && editorView?.ready()) editorView.undo()
    else if (!workspace.undo())
      say(
        editorView?.ready()
          ? `Nothing to undo here: what was typed is undone in the editor (${hotkey('Esc')})`
          : 'Nothing to undo',
      )
  }

  /** Loads the example or local file before or after this one: one ring, going round at the ends. */
  function step(by: 1 | -1) {
    const ring = [
      ...Object.keys(examples).map((example) => ({ example })),
      ...slotList.map(({ n }) => ({ n })),
    ]
    if (!ring.length) return
    const at = ring.findIndex((r) =>
      'n' in r ? r.n === slot : slot === undefined && r.example === name,
    )
    // from nowhere, from the first or the last
    const from = at < 0 && by < 0 ? 0 : at
    const next = ring[(from + by + ring.length) % ring.length]!
    if ('n' in next) openSlot(next.n)
    else pick(next.example)
  }

  /** Shows the code, to type in, or hides it. */
  function toggleEditor(event: KeyboardEvent) {
    // or the letter would be typed
    event.preventDefault()
    editing = !editing
    if (editing) void tick().then(() => editorView?.focus())
  }

  /** A key of a recording. A scenario that is recorded gets the line of what it does now. */
  function toggleRecording(mode: Mode) {
    recorder.page({ do: 'record', mode: recording.phase === 'idle' ? mode : 'stop' })
    recording.toggle(mode)
  }

  const cycleTheme = () =>
    (theme = themeNames[(themeNames.indexOf(theme) + 1) % themeNames.length]!)
  /** What the letters that only turn something on or off, or round, do. */
  const switches = {
    balls: () => (balls = !balls),
    wireframe: () => (wireframe = !wireframe),
    technical: () => (technical = !technical),
    grid: () => (grid = !grid),
    labels: () => (labels = !labels),
    theme: cycleTheme,
    hotkeys: () => (showHotkeys = !showHotkeys),
    fullscreen: toggleFullscreen,
    collapse: () => workspace.toggleFold(),
    bypass,
    mute,
    solo,
    scenario: () => scenarios?.toggle(),
    autopilot: () => (autopilot = !autopilot),
    flowFx: () => (flowFx = !flowFx),
    camera: () => recorder.camera(view3d?.pose()),
    screenshot: () => recorder.page({ do: 'screenshot' }),
    recordAudio: () => toggleRecording('audio'),
    recordVideo: () => toggleRecording('video'),
  }

  function toggleRun() {
    // a silent run of an agent is not the user's to stop: running plays over it
    if (session.playing && !session.silent) session.stop()
    else void session.run(workspace.code)
  }

  function onkeydown(event: KeyboardEvent) {
    // Shift holds the notes of the keyboards and pads of the 3D view
    voices.sustain(holds(event))
    // also when held, or the focused button would take the repeats
    if (isRunKey(event)) event.preventDefault()
    touch()
    if (isUndoKey(event)) {
      event.preventDefault()
      undo()
      return
    }
    if (isApplyKey(event)) {
      event.preventDefault()
      button.refresh()
      return
    }
    if (isFocusEditorKey(event)) {
      event.preventDefault()
      if (event.repeat) return
      editing = true
      void tick().then(() => editorView?.focus())
      return
    }
    const action = keyAction(event, keyboards.length > 0)
    // meant for the editor that is on its way: none of them is to change anything
    if (editing && !editorView?.ready() && action !== 'escape') return
    perform(action, event)
  }

  /** What a key asks for, when it asks for something. */
  function perform(action: ReturnType<typeof keyAction>, event: KeyboardEvent) {
    if (action === 'run') toggleRun()
    else if (action && action in switches) switches[action as keyof typeof switches]()
    else if (action === 'floorUp') view3d?.shiftFloor(1)
    else if (action === 'floorDown') view3d?.shiftFloor(-1)
    else if (action === 'tiltUp') view3d?.stepTilt(1)
    else if (action === 'tiltDown') view3d?.stepTilt(-1)
    else if (action === 'previous') step(-1)
    else if (action === 'next') step(1)
    else if (action === 'escape') toggleEditor(event)
    else if (action === 'remove' && removable && removal) apply(removal)
  }

  /** Chrome clicks a focused button when Space is let go. */
  function onkeyup(event: KeyboardEvent) {
    voices.sustain(holds(event))
    if (isRunKey(event)) event.preventDefault()
  }

  // a camera that films by itself is for the picture alone: it starts with the HUD gone
  $effect(() => {
    if (autopilot && session.playing) untrack(hud.hush)
  })

  cursorless(() => autopilot && session.playing && !hud.awake && !menuOpen)
  function load(next: string, file: string) {
    session.stop()
    session.forgetMix()
    pristine = next
    workspace.code = next
    recorder.loaded(next)
    workspace.history = []
    filename = file
    flash()
    generation++
    workspace.refused = ''
    workspace.selected = []
    chosen = []
    void (AUTO_RUN ? session.run(next) : session.warmup(next))
  }

  onMount(() => {
    if (!AUTO_RUN) void session.warmup(workspace.code)
    hud.wake()
    flash()
    if (hello) say(hello)
    document.addEventListener('fullscreenchange', onfullscreen)
    addEventListener('hashchange', onhash)
    if (!openShared()) openLinked()
    return () => {
      hud.stop()
      document.removeEventListener('fullscreenchange', onfullscreen)
      removeEventListener('hashchange', onhash)
    }
  })

  const onfullscreen = () => (fullscreen = !!document.fullscreenElement)

  /** The address of what is open, in place of a link that was read. */
  const addressOpen = () => address(slot === undefined ? name || undefined : slotHash(slot))

  /** A scenario of a link goes in the panel, and the address is that of the document again. */
  function openLinked() {
    if (!scenarios?.openLinked()) return false
    addressOpen()
    return true
  }

  const openShared = () =>
    openScriptLink({
      openSlot: (n) => (n === slot ? addressOpen() : openSlot(n)),
      keep: (code) => begin(code, 'shared.js', 'file', 'Shared script kept'),
      failed: (message) => (addressOpen(), say(message)),
    })

  /** The user typed another address, or went back. */
  function onhash() {
    if (openShared() || openLinked()) return
    const to = wanted()
    const n = slotOfHash(to)
    if (n !== undefined) openSlot(n)
    else if (to in examples && to !== name) pick(to)
  }

  let scenarios = $state<ScenarioDock>()

  /** What the lines of the menu do. */
  /** What each line of the menu that switches something on or off does. */
  const flips: Record<Flag, () => void> = {
    names: () => (names = !names),
    types: () => (types = !types),
    labels: () => (labels = !labels),
    grid: () => (grid = !grid),
    wireframe: () => (wireframe = !wireframe),
    technical: () => (technical = !technical),
    info: () => (info = !info),
    showStereo: () => (showStereo = !showStereo),
    showHistory: () => (showHistory = !showHistory),
    showWave: () => (showWave = !showWave),
    showSpectrum: () => (showSpectrum = !showSpectrum),
    showLoudness: () => (showLoudness = !showLoudness),
    showMidi: () => (showMidi = !showMidi),
    showFps: () => (showFps = !showFps),
    autopilot: () => (autopilot = !autopilot),
    flowFx: () => (flowFx = !flowFx),
    autopilotSelects: () => (autopilotSelects = !autopilotSelects),
    showAgent: () => (showAgent = !showAgent),
    exclusiveSolo: () => (exclusiveSolo = !exclusiveSolo),
    agentSilent: () => (agentSilent = !agentSilent),
    diagnose: () => (diagnose = !diagnose),
    editing: () => {
      editing = !editing
      if (editing) void tick().then(() => editorView?.focus())
    },
  }

  const menuActions: MenuActions = {
    create,
    openFile: () => fileInput?.click(),
    save: () => downloadText(shownName, workspace.code),
    share: () => void shareScript(workspace.code).then(say),
    openSlot,
    deleteSlot,
    pick,
    toggleRun,
    scenario: () => scenarios?.open(),
    bypass,
    mute,
    solo,
    undo,
    remove: () => removal && apply(removal),
    floor: (by) => view3d?.shiftFloor(by),
    resetLayout: () => void apply({ type: 'place', cells: {} }),
    optimizeLayout: search.start,
    toggleFullscreen,
    resetView: () => view3d?.resetView(),
    toggleFold: () => workspace.toggleFold(),
    toggle: (flag: Flag) => flips[flag](),
    setTheme: (id) => (theme = id),
    setFidelity: (value) => (midiFidelity = value),
    setShape: (next) => (shape = next),
    setVideoFps: (next) => (videoFps = next),
    recordAudio: () => toggleRecording('audio'),
    recordVideo: () => toggleRecording('video'),
    hotkeys: () => (showHotkeys = !showHotkeys),
    securityPolicy: () => (session.policyOpen = true),
    github: () => window.open(REPOSITORY, '_blank', 'noopener'),
  }

  /** The lines of the menu of the hexagon. */
  const menu = $derived(
    appMenu(
      {
        flags: {
          names,
          types,
          labels,
          grid,
          technical,
          wireframe,
          info,
          showStereo,
          showHistory,
          showWave,
          showSpectrum,
          showLoudness,
          showMidi,
          showFps,
          autopilot,
          flowFx,
          autopilotSelects,
          showAgent,
          exclusiveSolo,
          agentSilent,
          diagnose,
          editing,
        },
        fullscreen,
        folded: workspace.folded,
        theme,
        themeNames,
        midiFidelity,
        shape,
        videoFps,
        examples: Object.keys(examples),
        example: name,
        slots: slotList,
        slot,
        playing: session.playing && !session.silent,
        bypassState,
        muteState,
        soloState,
        canUndo: editing || workspace.history.length > 0,
        canRemove: removable && !!removal,
        canMove: workspace.selected.length > 0,
        canOptimize: linked && (!search.run || search.run.done),
      },
      menuActions,
    ),
  )
  /** The lines of the menu of the add button: the node types that can be added. */
  const additions = $derived(editor ? addMenu(addNode) : undefined)
  let fileInput = $state<HTMLInputElement>()

  const drop = new DropImport({
    session,
    workspace,
    sceneLeft: () => (editing ? panel : 0),
    fidelity: () => midiFidelity,
    replace: (code, file) => begin(code, file, 'file', 'Opened file'),
  })
  /** Where the 3D view can be seen from: the code, when it is shown, covers the left of it. */
  const sceneLeft = $derived(editing ? panel : 0)
</script>

<svelte:window
  bind:innerWidth={screenWidth}
  bind:innerHeight={screenHeight}
  ondragovercapture={drop.ondragover}
  ondragleave={drop.ondragleave}
  ondropcapture={drop.ondrop}
  {oncopy}
  {onpaste}
  {onkeydown}
  {onkeyup}
  onpointerdowncapture={touch}
  onblur={() => voices.sustain(false)}
  onpointermove={hud.wake}
  onpointerdown={hud.wake}
  onwheel={hud.wake}
  onkeydowncapture={hud.wake}
/>

<View3d
  bind:this={view3d}
  show={{
    graph: shown,
    selected: workspace.selected,
    playing: session.playing,
    errors: session.errors.length,
    document: generation,
    loading: session.loading,
    cells: viewCells,
    locked,
    balls,
    wireframe,
    grid,
    technical,
    theme,
    title:
      slot !== undefined ? `Local #${slot}: ${shownName}` : name ? `Example: ${name}` : shownName,
    hud: showFps && !recording.framed && (hud.awake || menuOpen),
    autopilot,
    flowFx,
    autopilotSelects,
    // the line to the scopes means nothing in a picture that has none of them
    scopes:
      autopilot && autopilotSelects && session.playing && !recording.framed
        ? scopePlace.rect
        : undefined,
    faded: !hud.awake && !menuOpen,
    inset: editing && !recording.framed ? panel : 0,
    names,
    types,
    labels,
    classLabels: classNames,
    connectable: !!editor,
    unwired,
    muted: marks3d.muted,
    bypassed: marks3d.bypassed,
    silenced: marks3d.silenced,
    soloed: marks3d.soloed,
    closed: marks3d.closed,
  }}
  live={session.live}
  onconnect={(from, to, param, ports) =>
    apply({
      type: 'connect',
      from,
      to,
      param,
      range: rangeFor(from, to, param),
      // from the port for notes of a plugin to that of another: `a.connectMidi(b)` of the code
      ...(ports?.from === 'out:note' && ports.to === 'in:note' ? { notes: true } : {}),
    })}
  onselect={select}
  onmove={(cells) => apply({ type: 'place', cells })}
  onpreview={(node, param, value) =>
    node.startsWith('transport:') ? tempo(node, value) : editor?.preview(node, param, value)}
  onbuilding={(on) => (laying = on)}
  onedit={(node, param, value) => {
    // the tempo of a transport is set while the code runs, and the code is not changed
    if (node.startsWith('transport:')) return tempo(node, value)
    chosen.push(sliderEdit(session.graph, { type: 'setParam', node, param, value }))
    write()
  }}
  onprop={(node, prop, value) =>
    node.startsWith('monitor:')
      ? apply({ type: 'setProp', node, prop: 'mode', value })
      : prop === 'thru' || node.startsWith('clip:')
        ? apply({ type: 'setProp', node, prop, value })
        : /^midi(out)?:/.test(node)
          ? void devices.chooseMidi(node)
          : prop === 'device' && devices.isInput(node)
            ? void devices.chooseInput(node)
            : prop === 'device'
              ? void devices.chooseOutput(node)
              : editor?.edit({ type: 'setProp', node, prop, value })}
  onplay={(node, note) => {
    noteLog.on(node, note)
    voices.down(`${node} ${note}`, playedBy(node), note)
  }}
  onrelease={(node, note) => {
    noteLog.off(node, note)
    voices.up(`${node} ${note}`)
  }}
  onopen={(node) => session.openGuiOf(node)}
  onclip={(node) => {
    const clip = session.live[node]?.clip
    if (clip)
      session.clip(clip.id, clip.state === 'playing' || clip.state === 'queued' ? 'stop' : 'start')
  }}
  ontransport={(node) => {
    const found = session.live[node]?.transport
    if (found) session.transport(found.id, found.playing ? 'stop' : 'play')
  }}
  onfail={(error) => {
    unavailable = error.message
    // the code is all there is to show
    editing = true
  }}
/>

<div class="over" class:hidden={!editing} inert={!editing}>
  <main>
    <div
      class="code"
      style:--code-bg={themeOf(theme).background}
      style:--code-line={themeOf(theme).grid}
      style:width="{panel}px"
    >
      <Editor
        shown={editing}
        gliding={autopilot && session.playing}
        {theme}
        bind:this={editorView}
        value={workspace.code}
        {generation}
        {marks}
        pick={typeOver}
        onchange={(next) => workspace.typed(next)}
        onescape={() => (editing = false)}
        onrun={toggleRun}
        onapply={button.refresh}
        oncursor={(position) => {
          if (linked) workspace.selected = findAt(session.graph, position)
        }}
      />
      {#if session.errors.length}
        <pre class="errors" style:--error={themeOf(theme).error}>{session.errors.join('\n')}</pre>
      {/if}
      <!-- drag to change the width of the code -->
      <div
        class="grip"
        role="separator"
        aria-orientation="vertical"
        onpointerdown={(event) => {
          event.preventDefault()
          const grip = event.currentTarget
          grip.setPointerCapture(event.pointerId)
          const move = (e: PointerEvent) =>
            (panel = Math.round(Math.min(innerWidth * 0.8, Math.max(240, e.clientX))))
          const up = () => {
            grip.removeEventListener('pointermove', move)
            grip.removeEventListener('pointerup', up)
          }
          grip.addEventListener('pointermove', move)
          grip.addEventListener('pointerup', up)
        }}
      ></div>
    </div>
  </main>
</div>

<!-- no picture: the computer keyboard plays the instruments of the selected keyboards -->
<Instruments
  enabled={session.playing && session.ready}
  play={playNote}
  release={releaseNote}
  keyboards={keyboards.map((id) => ({ id, names: routed(id) }))}
  lit={(id, notes) => view3d?.hit(id, notes)}
  heard={(node, note, on) => (on ? noteLog.on(node, note) : noteLog.off(node, note))}
/>

<!-- no picture: MIDI devices play the instruments of the MIDI nodes -->
<MidiInputs
  enabled={session.playing && session.ready}
  play={playNote}
  release={releaseNote}
  {glow}
  heard={(node, note, on) => (on ? noteLog.on(node, note) : noteLog.off(node, note))}
  {inputs}
/>

<DeviceMenus
  theme={themeOf(theme)}
  confirming={devices.confirming}
  midiDevices={devices.midiDevices}
  inputDevices={devices.inputDevices}
  outputs={devices.outputs}
  output={devices.outputs ? session.outputDevices[devices.outputs.node] : undefined}
  onconfirm={devices.useOutput}
  onmidi={devices.useMidi}
  oninput={devices.useInput}
  onoutput={devices.chooseDevice}
  oncancel={devices.cancel}
/>

<input
  bind:this={fileInput}
  type="file"
  accept=".js"
  hidden
  onchange={async ({ currentTarget }) => {
    const file = currentTarget.files?.[0]
    if (file) begin(await file.text(), file.name, 'file', 'Opened file')
    currentTarget.value = ''
  }}
/>

<ScenarioDock
  bind:this={scenarios}
  {recorder}
  {editing}
  {theme}
  {info}
  debug={technical}
  error={themeOf(theme).error}
  {say}
  page={{
    workspace,
    slot: () => slot,
    create,
    reload: () => load(fresh, 'new.js'),
    ui: (action) => (editing = action === 'open editor'),
    host: {
      themeNames,
      setTheme: (name) => (theme = name as ThemeName),
      examples,
      filenames,
      load,
      select,
      hud: hud.pinTo,
      info: (show) => (info = show),
      debug: (show) => (technical = show),
      flow: (show) => (flowFx = show),
      fps: (show) => (showFps = show),
      record: (mode) => recording.command(mode),
      ids: () => [...session.graph.nodes, ...shown.edges].map((n) => n.id),
      view: () => view3d,
      hush: hud.hush,
    },
  }}
/>

{#if search.run}
  <Optimizer
    run={search.run}
    theme={themeOf(theme)}
    left={editing ? panel : 0}
    oncancel={search.cancel}
    onclose={search.run.error ? search.cancel : search.close}
    faded={!hud.awake && !menuOpen}
  />
{/if}
{#if info && lead !== undefined}
  <Info
    graph={shown}
    live={session.live}
    id={lead}
    theme={themeOf(theme)}
    kept={whyKept}
    faded={!hud.awake && !menuOpen}
    bind:height={infoHeight}
  />
{/if}
{#if scoped && lead !== undefined && (leadData || midiLead)}
  <Scopes
    data={leadData}
    fresh={leadFresh ?? undefined}
    midi={midiLead === undefined
      ? undefined
      : { log: () => noteLog.of(midiLead), now: noteLog.now }}
    theme={themeOf(theme)}
    show={pictures}
    inset={editing ? panel : 0}
    left={leftEdge}
    right={hudWidth(2 + hudFits.size)}
    faded={false}
    id={lead}
  />
{/if}

<HexMenu
  types={[...nodeTypes, ...eventTypes, ...compositeTypes]}
  disabled={!editor}
  onpick={(type) => addNode(type as NodeType | EventType | CompositeType)}
  onopen={(x, y) => view3d?.pointAt(x, y)}
  onmenu={(open) => (menuOpen = open)}
/>

<Hud
  theme={themeOf(theme)}
  fits={hudFits}
  playing={session.playing && !session.silent}
  pen={workspace.pen}
  onpen={() => (workspace.pen = !workspace.pen)}
  faded={!hud.awake}
  items={menu}
  {additions}
  {removable}
  selected={workspace.selected.length > 0}
  bypass={bypassState}
  mute={muteState}
  solo={soloState}
  onbypass={bypass}
  onmute={mute}
  onsolo={solo}
  onrun={() => session.run(workspace.code)}
  onstop={() => session.stop()}
  onrefresh={button.refresh}
  sync={button.sync}
  syncTip={button.tip}
  updates={session.updates}
  restarts={session.restarted}
  refusals={workspace.refusals}
  onremove={() => removal && apply(removal)}
  onfloor={(by) => view3d?.shiftFloor(by)}
  top={info && lead !== undefined ? infoHeight : 0}
  height={screenHeight}
  left={sceneLeft}
  onediting={() => {
    editing = !editing
    if (editing) void tick().then(() => editorView?.focus())
  }}
  onmenu={(open) => (menuOpen = open)}
/>

<div class="notes">
  {#if unavailable}<span class="note">3D view unavailable: {unavailable}</span>{/if}
  {#if agentBusy > 0}<span class="note" data-agent-busy>An AI agent is working…</span>{/if}
  {#if session.errors.length && !editing}<span class="note">
      {session.errors.length} error{session.errors.length > 1 ? 's' : ''}, open the editor
      <kbd>{hotkey('Esc')}</kbd>
    </span>{/if}
  {#each scenarios?.notes() ?? [] as n}<span class="note" data-note="scenario">{n}</span>{/each}
  {#if notice}<span class="note" data-note="notice">{notice}</span>{/if}
  {#if workspace.refused}<span class="note" data-note="refused">Not done: {workspace.refused}</span>
  {:else if block.error}<span class="note">{block.error}</span>
  {/if}
</div>

<!-- outside .notes: its transform would make the corner that of the notes -->
{#if flashed.text}{#key flashed.count}<span class="flash" data-flash>
      {flashed.text}
    </span>{/key}{/if}

{#if drop.importing}
  <ImportCard
    state={drop.importing}
    written={drop.written}
    refused={drop.refused}
    oncancel={drop.cancel}
    onclose={drop.close}
  />
{/if}

{#if showAgent}
  <AgentSession onclose={() => (showAgent = false)} />
{/if}

<SecurityLayer {session} />
<WamLayer {session} onsave={(node, state) => workspace.apply({ type: 'setState', node, state })} />

{#if recording.phase !== 'idle' || recording.note}
  <!-- in the top left, by the editor button: not on the canvas, so not in the file -->
  <div
    class="recording"
    data-recording={recording.phase}
    style:left="{(editing ? panel : 0) + 56}px"
  >
    {#if recording.phase === 'armed'}
      <span class="dot hollow"></span>REC armed, {recording.mode === 'video'
        ? SHAPES[shape].width + '×' + SHAPES[shape].height
        : 'sound'}
    {:else if recording.phase === 'on'}
      <span class="dot"></span>REC {Math.floor(recording.seconds / 60)}:{String(
        recording.seconds % 60,
      ).padStart(2, '0')}
    {:else if recording.phase === 'saving'}
      saving…
    {:else}
      {recording.note}
    {/if}
  </div>
{/if}

{#if showHotkeys}
  <HotkeysPanel onclose={() => (showHotkeys = false)} />
{/if}

{#if drop.hint}
  <div
    class="drop-hint"
    data-drop-hint
    style:left="{sceneLeft ? sceneLeft + 1 : 0}px"
    style:--back={themeOf(theme).background}
    style:--text={themeOf(theme).text}
    style:--line={themeOf(theme).grid}
  >
    {drop.hint}
  </div>
{/if}

{#if session.loading || laying}
  {@const { found, expected } = session.loading ?? { found: 0 }}
  <div
    class="loading"
    data-note={session.loading ? 'loading' : 'building'}
    style:--dim={themeOf(theme).background}
  >
    <Loader accent={themeOf(theme).categories.misc.ring} dim={themeOf(theme).grid} />
    <!-- not to be seen, but there to be read -->
    <span class="reader">
      {expected
        ? `${found} of ${expected} nodes`
        : laying && !session.loading
          ? 'Laying out…'
          : 'Loading…'}
    </span>
  </div>
{/if}

<style>
  .recording {
    position: fixed;
    top: 12px;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 24px;
    font:
      12px/1 system-ui,
      sans-serif;
    color: #fff;
    text-shadow: 0 0 3px rgba(0, 0, 0, 0.8);
    pointer-events: none;
  }
  .recording .dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: #f33;
  }
  .recording .dot.hollow {
    background: none;
    box-shadow: inset 0 0 0 1.5px #f33;
  }
  .drop-hint {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    z-index: 30;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--back) 94%, transparent);
    color: var(--text);
    font-size: 18px;
    pointer-events: none;
  }
  .over {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: flex;
    flex-direction: column;
  }
  .hidden {
    opacity: 0;
    pointer-events: none;
  }
  /* the code alone, with the 3D view around it and behind it */
  .over {
    pointer-events: none;
  }
  .over .code {
    pointer-events: auto;
    background: color-mix(in srgb, var(--code-bg) 94%, transparent);
  }
  .flash {
    position: fixed;
    top: 16px;
    right: 20px;
    /* over the loader (9) */
    z-index: 10;
    color: var(--text);
    pointer-events: none;
    animation: flash-out 2.5s ease-in forwards;
  }
  @keyframes flash-out {
    0%,
    60% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
  .note {
    padding: 12px 20px;
    /* as a menu and the tooltips: the colours of the page, not of the 3D view */
    border: 1px solid var(--menu-rule);
    border-radius: 8px;
    background: var(--menu-bg);
    backdrop-filter: blur(6px);
    color: var(--text);
    line-height: 1.4;
    /* a long one, such as why a scenario failed, goes over more lines */
    width: max-content;
    max-width: min(640px, calc(100vw - 64px));
    white-space: normal;
    overflow-wrap: anywhere;
  }
  /* the key is dimmed, as in the menus and the tooltips */
  .note kbd {
    font: inherit;
    margin-left: 8px;
    color: var(--text-dim);
  }
  main {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
  }
  /* a shot is of the picture alone: no note and no name of the file (see scenario/page.ts) */
  :global(body[data-shot]) :is(.notes, .flash) {
    display: none;
  }
  /* at the bottom, over everything: the corner below has the frame rate */
  .notes {
    position: absolute;
    bottom: 76px;
    left: 50%;
    z-index: 6;
    transform: translateX(-50%);
    display: flex;
    gap: 12px;
    white-space: nowrap;
    font-size: 13px;
    pointer-events: none;
  }
  /* dims the page and has the loader in the middle, over everything, and out of the way of the pointer */
  .loading {
    position: absolute;
    inset: 0;
    z-index: 9;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    background: color-mix(in srgb, var(--dim) 65%, transparent);
    font-size: 13px;
    color: var(--text);
    pointer-events: none;
    /* a load that is quick is not to flash it */
    animation: appear 0.4s ease-out 0.3s backwards;
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
  .reader {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .code {
    position: relative;
    flex: none;
    background: color-mix(in srgb, var(--code-bg) 98%, transparent);
    display: flex;
    flex-direction: column;
    border-right: 1px solid var(--code-line);
  }
  :global(html[data-cursorless], html[data-cursorless] *) {
    cursor: none !important;
  }
  .grip {
    position: absolute;
    top: 0;
    right: -4px;
    bottom: 0;
    width: 8px;
    cursor: col-resize;
    z-index: 3;
  }
  .errors {
    margin: 0;
    padding: 8px;
    max-height: 30%;
    overflow: auto;
    color: var(--error);
    font-size: 11px;
    white-space: pre-wrap;
  }
</style>
