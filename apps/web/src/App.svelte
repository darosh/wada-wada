<script lang="ts">
  import {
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
    isNodeEntry,
    nodeTypes,
    paramEditing,
    pasteSnippet,
    propEditing,
    readMeta,
    tipsOf,
    removalReason,
    snippetOf,
    sourcesOf,
    wiringReason,
    type Edit,
    type EventType,
    type NodeType,
  } from '@wada-wada/graph'
  import { scopeId, type ScopeTarget } from '@wada-wada/sandbox'
  import { recall, recallOutput, remember, rememberOutput } from './preferences.ts'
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
  import {
    categoryNames,
    categoryOf,
    editableOf,
    layoutProblem,
    themeNames,
    themeOf,
    type CategoryName,
    type ThemeName,
  } from '@wada-wada/ui-3d'
  import { createVoices, holds } from './voices.ts'
  import { onMount, tick, untrack } from 'svelte'
  import { AUTO_RUN, REPOSITORY } from './config.ts'
  import Editor from './Editor.svelte'
  import type { Editor as GraphEditor } from './edits.ts'
  import Hud, { type MenuItem } from './Hud.svelte'
  import HexMenu from './HexMenu.svelte'
  import { hotkey } from './hotkeys.ts'
  import Info from './Info.svelte'
  import Optimizer from './Optimizer.svelte'
  import { optimizeLayout, type Optimization, type Running as Search } from './layout-ga/client.ts'
  import Scopes from './Scopes.svelte'
  import { files } from './examples.ts'
  import fresh from './example-new.js?raw'
  import Instruments from './Instruments.svelte'
  import MidiInputs from './MidiInputs.svelte'
  import { createMidiOutput, deviceNames, hasMidi } from './midi.ts'
  import { createNoteLog } from './notelog.ts'
  import Loader from './Loader.svelte'
  import ImportCard from './midi-import/ImportCard.svelte'
  import AgentSession from './AgentSession.svelte'
  import {
    importFile,
    droppedKind,
    isMidiName,
    isScriptName,
    type ImportState,
    type Running,
  } from './midi-import/client.ts'
  import { isRunKey, keyAction, typed } from './keys.ts'
  import { installAgent } from './agent/index.ts'
  import { isInMeta } from './apply.ts'
  import { Session } from './session.svelte.ts'
  import { Workspace } from './workspace.svelte.ts'
  import View3d from './View3d.svelte'

  // `examples/` and its subfolders, loaded before the app is mounted; the ones in `dev/` and
  // `test/` are only there in development
  // `example-drone.js` is "drone", `play-kick.js` is "play-kick", and `dev/a.js` is "dev/a"
  const examples: Record<string, string> = {}
  const filenames: Record<string, string> = {}
  for (const [path, code] of Object.entries(files)) {
    const [, folder = '', file] = /examples\/(?:(.*)\/)?([^/]+)$/.exec(path) ?? []
    const name = `${folder ? `${folder}/` : ''}${file!.replace(/^example-|\.js$/g, '')}`
    examples[name] = code
    filenames[name] = file!
  }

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
  const workspace = new Workspace(session, initial)
  /** What the user chose of the 3D view on an earlier visit. */
  const kept = recall(themeNames)
  let generation = $state(0)
  let filename = $state(restored ? restored.filename : first ? filenames[first]! : 'new.js')
  /** The slots that are kept, for the menu. */
  let slotList = $state.raw<{ n: number; filename: string }[]>([])
  function refreshSlots() {
    slotList = listSlots().flatMap((n) => {
      const found = readSlot(n)
      return found ? [{ n, filename: found.filename }] : []
    })
  }
  refreshSlots()

  /** What is told in the corner: for 2 seconds at least, and until the user does something. */
  let notice = $state('')
  let noticeTimer: ReturnType<typeof setTimeout> | undefined
  let noticeAge: 'new' | 'armed' | 'old' = 'new'
  let noticeTouched = false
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
  /** The 3D view shows its honeycomb. */
  let grid = $state(kept.grid ?? true)
  /** The connection points of the 3D view face their peer as the camera turns. */
  let facingPorts = $state(false)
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
  let exclusiveSolo = $state(kept.exclusiveSolo ?? true)
  let agentSilent = $state(kept.silentAgent ?? true)
  /** How much of the notes of a dropped MIDI file must stay. */
  let midiFidelity = $state(kept.midiFidelity ?? 0.95)
  let agentBusy = $state(0)
  /** The list of what the agent did in its latest session. */
  let showAgent = $state(false)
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
      exclusiveSolo,
      silentAgent: agentSilent,
      midiFidelity,
    }),
  )
  /** Why there is no 3D view. */
  let unavailable = $state('')
  /** The width of the code, in pixels, as the user dragged it, or as it is at first. */
  let panel = $state(Math.min(1024, Math.round(innerWidth / 3)))
  /** The buttons and the frame rate are there, until the user has done nothing for a while. */
  let awake = $state(true)
  let menuOpen = $state(false)
  let fullscreen = $state(!!document.fullscreenElement)
  let view3d = $state<View3d>()

  /** The name of the output device the user chose, kept for the next visit. */
  const saved = recallOutput()
  let output = $state(saved)
  session.sink = saved ?? ''

  /** The output devices to choose from, while the menu is open. */
  let outputs = $state.raw<{ id: string; label: string }[]>()

  /** Moves the sound to a device by its name, and keeps the choice for the next visit. */
  async function useOutput(label: string) {
    outputs = undefined
    confirming = undefined
    // to or from the default device the sandbox must be made again: only one that has
    // the origin of the page can use a device
    const again = !!label !== !!session.sink
    const why = again ? undefined : await session.setSink(label)
    if (why) {
      workspace.refused = why
      return
    }
    output = label || undefined
    rememberOutput(output)
    if (again) {
      session.sink = label
      if (session.playing) void session.run(workspace.code, true)
    }
  }

  /** The device that waits for the user to accept what it costs. */
  let confirming = $state<string>()

  /** A device asks for a sandbox that shares the origin of the page: the user must agree. */
  function chooseDevice(label: string) {
    if (label && !session.sink) confirming = label
    else void useOutput(label)
  }

  /**
   * Lets the user choose the output device of the sound. Chrome has no picker of its
   * own yet, so the names come from the list of devices, which needs the permission for
   * the microphone once: without it the browser gives no names.
   */
  async function chooseOutput() {
    workspace.refused = ''
    const media = navigator.mediaDevices as MediaDevices & {
      selectAudioOutput?: () => Promise<{ deviceId: string; label: string }>
    }
    try {
      if (media.selectAudioOutput) {
        return chooseDevice((await media.selectAudioOutput()).label)
      }
      if (!media.enumerateDevices) throw new Error('page is not secure, no output can be chosen')
      let found = await media.enumerateDevices()
      if (found.some((d) => d.kind === 'audiooutput' && !d.label)) {
        const stream = await media.getUserMedia({ audio: true })
        for (const track of stream.getTracks()) track.stop()
        found = await media.enumerateDevices()
      }
      outputs = found
        .filter((d) => d.kind === 'audiooutput')
        .map((d) => ({ id: d.deviceId, label: d.label }))
    } catch (error) {
      // closing the picker is no error
      if ((error as Error).name !== 'NotAllowedError') workspace.refused = (error as Error).message
      else if (!media.selectAudioOutput)
        workspace.refused = 'allow the microphone to list output devices'
    }
  }

  /** The MIDI devices to choose from for a node, while the menu is open. */
  let midiDevices = $state.raw<{ node: string; names: string[]; chosen: string }>()

  /** Lets the user choose the device of a MIDI node, or all of them. */
  async function chooseMidi(node: string) {
    workspace.refused = ''
    if (!hasMidi()) {
      workspace.refused = 'this browser has no MIDI: Safari and the browsers of the iPad do not'
      return
    }
    try {
      const access = await navigator.requestMIDIAccess()
      const out = node.startsWith('midiout:')
      const names = deviceNames(out ? access.outputs : access.inputs)
      const chosen = session.graph.nodes.find((n) => n.id === node)?.event
      midiDevices = {
        node,
        names,
        chosen: chosen?.kind === 'midi' || chosen?.kind === 'midiOut' ? chosen.device : '',
      }
    } catch (error) {
      workspace.refused = (error as Error).message || 'MIDI is not allowed'
    }
  }

  function useMidi(node: string, device: string) {
    midiDevices = undefined
    apply({ type: 'setProp', node, prop: 'device', value: device })
  }

  const edited = $derived(session.source !== undefined && session.source !== workspace.code)

  /** A node is watched at its output, a cable at the output it comes from. */
  const target = (id: string): ScopeTarget | undefined => {
    // a cable of the collapsed view is watched where the cable of the code comes from
    const edge = session.graph.edges.find((e) => e.id === (cablesOf(id)[0] ?? id))
    if (edge) return edge.kind === 'event' ? undefined : { node: edge.from, output: edge.output }
    const node = session.graph.nodes.find((n) => n.id === id)
    // notes have no signal to look at
    return node && !isEventNode(node) ? { node: id, output: 0 } : undefined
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
    showWave || showHistory || showSpectrum || showStereo || showLoudness || showMidi,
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
          ['MidiIn', 'MidiOut', 'MidiMonitor', 'Keyboard', 'Pad', 'Instrument', 'Clip'].includes(
            n.type,
          ),
      )
      ? lead
      : undefined,
  )
  const leadData = $derived.by(() => {
    const at = lead === undefined ? undefined : target(lead)
    return at ? session.scopes[scopeId(at)] : undefined
  })

  // while a run is under way, the graph on screen may be of the text before it
  const linked = $derived(session.ready && !edited)
  const marks = $derived(
    workspace.selected.flatMap((id) =>
      id.startsWith('tip:')
        ? (tips.find((t) => t.id === id)?.source ?? [])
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
  const marks3d = $derived(mixMarks(session.graph, session.muted, session.soloed))

  /** The cells of the view: those of the collapsed view, else those of the view, else where they were. */
  const viewCells = $derived(
    workspace.folded
      ? { ...workspace.before, ...block.meta?.cells, ...block.meta?.collapsed }
      : block.meta?.cells,
  )
  /** The tips are always those of the text, as they need no run. */
  const tips = $derived(tipsOf(workspace.code))
  const shown = $derived.by(() => {
    const { nodes, edges } = session.graph
    // not before the graph is there: alone they would be laid out on a bare grid, under the loader
    const waiting = !!session.loading || (!session.ready && !nodes.length)
    const all = [...nodes.filter((n) => n.type !== 'Tip'), ...(waiting ? [] : tips)]
    return collapseGraph(
      {
        nodes: all.filter((n) => !workspace.deleted.has(n.id)),
        edges: edges.filter((e) => !workspace.deleted.has(e.from) && !workspace.deleted.has(e.to)),
      },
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

  /** The search for a better layout, while there is one. */
  let optimizing = $state<Optimization>()
  let optimizer: Search | undefined
  /** The text that it was started on: another one is another graph. */
  let optimizedText = ''
  /** The cells at the start, to tell whether anything moved. */
  let optimizedCells = ''
  let shownAt = 0
  let showTimer: ReturnType<typeof setTimeout> | undefined
  /** How often the best is shown in the view, in milliseconds: every showing routes the links again. */
  const SHOW_EVERY = 150

  /** The best layout in the view, not in the code: nothing runs again, and what plays goes on. */
  function showBest() {
    showTimer = undefined
    shownAt = performance.now()
    if (optimizing) view3d?.preview(optimizing.overall.cells)
  }
  function startOptimizing() {
    if (optimizer || !view3d || !linked) return
    // the selected nodes stay where they are
    const problem = layoutProblem(shown, view3d.cells(), workspace.selected)
    optimizedText = workspace.code
    optimizedCells = JSON.stringify(view3d.cells())
    optimizer = optimizeLayout(problem, (state) => {
      const better = state.overall !== optimizing?.overall
      optimizing = state
      if (!better) return
      const wait = SHOW_EVERY - (performance.now() - shownAt)
      if (wait <= 0) showBest()
      else showTimer ??= setTimeout(showBest, wait)
    })
  }
  function stopOptimizing() {
    clearTimeout(showTimer)
    showTimer = undefined
    optimizer?.cancel()
    optimizer = undefined
    optimizing = undefined
  }
  /** Puts the nodes back where they were. */
  function cancelOptimizing() {
    stopOptimizing()
    view3d?.preview()
  }
  /** Writes the best layout, which is in the view already, as one edit that can be undone. */
  function keepOptimized() {
    const best = optimizing?.overall
    // the panel stays, with what was found, until it is closed
    clearTimeout(showTimer)
    showTimer = undefined
    optimizer?.cancel()
    optimizer = undefined
    if (!best) return
    view3d?.preview(best.cells)
    const cells = view3d?.cells()
    // nothing moved: nothing to write, and the nodes are not pinned for it
    if (cells && JSON.stringify(cells) !== optimizedCells) {
      apply({ type: 'place', cells })
    }
  }
  function closeOptimized() {
    optimizing = undefined
  }
  /** How long the panel stays after a search that ended well, in a build for the public. */
  const OPTIMIZED_STAYS = 2500
  // development keeps it, for looking at the numbers; an error is never taken away
  $effect(() => {
    if (!import.meta.env.PROD || !optimizing?.done || optimizing.error) return
    const timer = setTimeout(closeOptimized, OPTIMIZED_STAYS)
    return () => clearTimeout(timer)
  })
  // another text is another graph, and the same one moved by hand is not what was searched
  $effect(() => {
    if (optimizer && workspace.code !== optimizedText) cancelOptimizing()
  })
  // it ends by itself: the best is kept
  $effect(() => {
    if (optimizing?.done && !optimizing.error) untrack(keepOptimized)
  })

  /** Adds a node, in the cell last clicked or the first free one to its right. */
  const addNode = (type: NodeType | EventType | CompositeType) => void workspace.addNode(type)
  $effect(() => workspace.place())
  $effect(() =>
    installAgent(workspace, {
      silent: () => agentSilent,
      examples: () => Object.keys(examples),
      busy: (delta) => (agentBusy += delta),
      newFile: create,
    }),
  )
  $effect(() => {
    workspace.view = view3d
  })

  /** Takes the selected nodes to the clipboard as code, to paste here or in another window. */
  function oncopy(event: ClipboardEvent) {
    if (typed(event) || !workspace.selected.length || !session.ready || edited) return
    const { text, skipped } = snippetOf(
      workspace.code,
      session.graph,
      workspace.selected,
      view3d?.cells(),
    )
    if (!text) {
      if (skipped.length) workspace.refused = `can't copy ${skipped[0]!.id}: ${skipped[0]!.why}`
      return
    }
    event.clipboardData?.setData('text/plain', text)
    event.preventDefault()
    workspace.refused = skipped.length
      ? `${skipped.map((s) => s.id).join(', ')} not copied: ${skipped[0]!.why}`
      : ''
  }

  /** Adds the code on the clipboard to the document, and selects what it made. */
  function onpaste(event: ClipboardEvent) {
    const text = event.clipboardData?.getData('text/plain')
    if (typed(event) || !text?.trim()) return
    event.preventDefault()
    workspace.refused = ''
    let pasted: ReturnType<typeof pasteSnippet>
    try {
      pasted = pasteSnippet(workspace.code, text)
    } catch (error) {
      workspace.refused = (error as Error).message
      return
    }
    const cells = view3d?.freeCells(pasted.cells) ?? pasted.cells
    if (!apply({ type: 'paste', text })) return
    workspace.selected = pasted.ids
    workspace.placing = cells
  }

  /** A property is first tried on what is playing: the browser knows what it takes. */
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

  const editor = $derived<GraphEditor | undefined>(
    session.ready && !edited && session.source !== undefined
      ? {
          document: workspace.code,
          edit: (edit) => (edit.type === 'setProp' ? setProp(edit) : void apply(edit)),
          preview: (node, param, value) => {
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
    if (edited) chosen = []
    else if (editor) untrack(write)
  })

  /** The values of nodes in 3D that can't be changed, by node. */
  const fixed = (document: string, param: string, node: string) => {
    try {
      const { main, addable } = paramEditing(document, session.graph, node, param)
      return !main && !addable
    } catch {
      return true
    }
  }
  const fixedProp = (document: string, prop: string, node: string) => {
    try {
      const { main, addable } = propEditing(document, session.graph, node, prop)
      return !main && !addable
    } catch {
      return true
    }
  }
  const locked = $derived(
    Object.fromEntries(
      session.graph.nodes.flatMap(({ id, type }) => {
        const found = editableOf(type)
        if (!found) return []
        // a pad and a keyboard are not in the code: nothing of them is fixed there
        if (
          type === 'Pad' ||
          type === 'Keyboard' ||
          type === 'MidiIn' ||
          type === 'MidiOut' ||
          type === 'MidiMonitor' ||
          type === 'Tip'
        )
          return [[id, []]]
        const { props } = found
        // a worklet has the parameters that its processor declares
        const params = found.named ? Object.keys(session.live[id]?.params ?? {}) : found.params
        const off = [
          ...(editor ? params.filter((param) => fixed(editor.document, param, id)) : params),
          // only what plays can tell whether a property is taken
          ...(editor && (session.playing || props.every((p) => constructorProps.includes(p)))
            ? props.filter((prop) => fixedProp(editor.document, prop, id))
            : props),
        ]
        return [[id, off]]
      }),
    ),
  )

  /**
   * The notes that sequences play go on to the keyboards, pads, monitors and MIDI outputs that
   * they are connected to, at the time that they play. The instruments in their code sound by
   * themselves, so they are left out.
   */
  const epoch = () => performance.timeOrigin + performance.now()
  /** What happens at a time of `ClipNote`, and what is waiting for its time when playing stops. */
  const waiting = new Map<ReturnType<typeof setTimeout>, () => void>()
  const starting = new Set<ReturnType<typeof setTimeout>>()
  /** An end is done when playing stops, a start is dropped. */
  function later(time: number, what: () => void, ends = false) {
    const timer = setTimeout(
      () => {
        waiting.delete(timer)
        starting.delete(timer)
        what()
      },
      Math.max(0, time - epoch()),
    )
    if (ends) waiting.set(timer, what)
    else starting.add(timer)
  }
  /** Stopped: notes that began end now, and those that did not begin are dropped. */
  $effect(() => {
    if (session.playing) return
    for (const timer of starting) clearTimeout(timer)
    starting.clear()
    for (const [timer, what] of waiting) {
      clearTimeout(timer)
      waiting.delete(timer)
      what()
    }
  })
  session.onNotes = (notes) => {
    for (const { node, note, at, length, instrument } of notes) {
      // a note ends a little before the next of its slot begins, so that the same note twice
      // in a row is two notes, and not one that never ends
      const end = at + length - Math.min(30, length * 0.2)
      // the MIDI scope of the sequence, and of the instrument it plays, shows the note
      const shown = [node, ...(instrument ? [`instrument:${instrument}`] : [])]
      later(at, () => {
        for (const id of shown) noteLog.on(id, note)
        later(
          end,
          () => {
            for (const id of shown) noteLog.off(id, note)
          },
          true,
        )
      })
      for (const to of routed(node).filter(isNodeEntry))
        later(at, () => {
          // the voice is there when the note ends, or never, and a failure is no stuck note
          const started = playNote(to, note).catch(() => undefined)
          later(
            end,
            () => void started.then((voice) => voice !== undefined && releaseNote(voice)),
            true,
          )
        })
    }
  }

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
  /** What a keyboard, pad or MIDI input plays: its instruments by name, and MIDI outputs by id. */
  const routed = (sender: string) =>
    session.graph.edges
      .filter((e) => e.from === sender)
      .flatMap((e) => {
        const event = session.graph.nodes.find((n) => n.id === e.to)?.event
        return event?.kind === 'instrument'
          ? [event.name]
          : event?.kind === 'midiOut' ||
              event?.kind === 'monitor' ||
              event?.kind === 'keyboard' ||
              event?.kind === 'pad'
            ? [e.to]
            : []
      })

  /** How many notes sound on a channel of a MIDI node. A short note is shown for a moment. */
  const busy = new Map<string, Map<number, number>>()
  function glow(node: string, channel: number, on: boolean) {
    const counts = busy.get(node) ?? new Map<number, number>()
    busy.set(node, counts)
    const move = () => {
      counts.set(channel, (counts.get(channel) ?? 0) + (on ? 1 : -1))
      view3d?.hit(
        node,
        [...counts].filter(([, n]) => n > 0).map(([c]) => c),
      )
    }
    if (on) move()
    else setTimeout(move, 150)
  }

  /** Notes that go out as MIDI have a voice of their own, below 0, so that a release finds them. */
  const sounding = new Map<
    number,
    { node: string; note: number; through?: Promise<number | undefined>[] }
  >()
  let lastVoice = 0
  const midiOutput = createMidiOutput()

  /** The notes that are sent to keyboards and pads now, with how many senders hold each. */
  const heard = new Map<string, Map<number, number>>()
  function hear(node: string, note: number, on: boolean) {
    const counts = heard.get(node) ?? new Map<number, number>()
    heard.set(node, counts)
    counts.set(note, Math.max(0, (counts.get(note) ?? 0) + (on ? 1 : -1)))
    view3d?.heard(
      node,
      [...counts].filter(([, n]) => n > 0).map(([n]) => n),
    )
  }

  /**
   * A keyboard or a pad is sent a note: it shows it, and passes it on unless it has thru off.
   * `path` is the keyboards and pads that the note went through, so that a loop in the file
   * is no endless one.
   */
  async function receive(
    name: string,
    note: number | undefined,
    velocity?: number,
    path: string[] = [],
  ) {
    const event = session.graph.nodes.find((n) => n.id === name)?.event
    if (note === undefined || path.includes(name)) return
    if (event?.kind !== 'keyboard' && event?.kind !== 'pad') return
    const voice = --lastVoice
    const through = event.thru
      ? routed(name).map((to) => playNote(to, note, velocity, [...path, name]))
      : []
    sounding.set(voice, { node: name, note, through })
    hear(name, note, true)
    noteLog.on(name, note)
    return voice
  }

  /**
   * Plays an instrument of the code, sends the note to a MIDI output or a monitor, or sends it
   * to a keyboard or a pad.
   */
  async function playNote(name: string, note?: number, velocity?: number, path: string[] = []) {
    if (name.startsWith('keyboard:') || name.startsWith('pad:'))
      return receive(name, note, velocity, path)
    if (name.startsWith('monitor:')) {
      if (note === undefined) return
      const voice = --lastVoice
      sounding.set(voice, { node: name, note })
      view3d?.note(name, note, true)
      noteLog.on(name, note)
      return voice
    }
    if (!name.startsWith('midiout:')) {
      const voice = await session.play(name, { note, velocity })
      // what an instrument plays is shown on the instrument, while the voice lasts
      if (voice !== undefined && note !== undefined) {
        playing.set(voice, { node: `instrument:${name}`, note })
        noteLog.on(`instrument:${name}`, note)
      }
      return voice
    }
    const event = session.graph.nodes.find((n) => n.id === name)?.event
    if (event?.kind !== 'midiOut' || note === undefined) return
    const voice = --lastVoice
    sounding.set(voice, { node: name, note })
    glow(name, event.channel, true)
    noteLog.on(name, note)
    await midiOutput.send(event.device, [
      0x90 | (event.channel - 1),
      note,
      Math.round((velocity ?? 0.8) * 127),
    ])
    return voice
  }

  /** The notes that sound on instruments, by voice. */
  const playing = new Map<number, { node: string; note: number }>()

  function releaseNote(voice: number) {
    const found = sounding.get(voice)
    if (!found) {
      const note = playing.get(voice)
      if (note) noteLog.off(note.node, note.note)
      playing.delete(voice)
      return session.release(voice)
    }
    sounding.delete(voice)
    noteLog.off(found.node, found.note)
    if (found.through) {
      // what it passed on ends with it
      for (const to of found.through) void to.then((v) => v !== undefined && releaseNote(v))
      return hear(found.node, found.note, false)
    }
    if (found.node.startsWith('monitor:')) return view3d?.note(found.node, found.note, false)
    const event = session.graph.nodes.find((n) => n.id === found.node)?.event
    if (event?.kind !== 'midiOut') return
    glow(found.node, event.channel, false)
    void midiOutput.send(event.device, [0x80 | (event.channel - 1), found.note, 0])
  }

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

  /** Loads the example before or after this one, going round at the ends. */
  function step(by: 1 | -1) {
    const names = Object.keys(examples)
    if (!names.length) return
    const at = names.indexOf(name)
    // after an opened file, from the first or the last
    const from = at < 0 && by < 0 ? 0 : at
    pick(names[(from + by + names.length) % names.length]!)
  }

  /** Shows the code, to type in, or hides it. */
  function toggleEditor(event: KeyboardEvent) {
    // or the letter would be typed
    event.preventDefault()
    editing = !editing
    if (editing) void tick().then(() => editorView?.focus())
  }

  const cycleTheme = () =>
    (theme = themeNames[(themeNames.indexOf(theme) + 1) % themeNames.length]!)
  /** What the letters that only turn something on or off, or round, do. */
  const switches = {
    balls: () => (balls = !balls),
    wireframe: () => (wireframe = !wireframe),
    grid: () => (grid = !grid),
    labels: () => (labels = !labels),
    ports: () => (facingPorts = !facingPorts),
    theme: cycleTheme,
    fullscreen: toggleFullscreen,
    collapse: () => workspace.toggleFold(),
    mute,
    solo,
  }

  function toggleRun() {
    // a silent run of an agent is not the user's to stop: running plays over it
    if (session.playing && !session.silent) session.stop()
    else void session.run(workspace.code)
  }

  /** Mod+Z outside the fields, which keep their own undo. */
  const isUndoKey = (event: KeyboardEvent) =>
    (event.metaKey || event.ctrlKey) &&
    !event.shiftKey &&
    !event.altKey &&
    event.key.toLowerCase() === 'z' &&
    !typed(event)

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
    const action = keyAction(event, keyboards.length > 0)
    // meant for the editor that is on its way: none of them is to change anything
    if (editing && !editorView?.ready() && action !== 'escape') return
    if (action === 'run') toggleRun()
    else if (action && action in switches) switches[action as keyof typeof switches]()
    else if (action === 'floorUp') view3d?.shiftFloor(1)
    else if (action === 'floorDown') view3d?.shiftFloor(-1)
    else if (action === 'previous') step(-1)
    else if (action === 'next') step(1)
    else if (action === 'escape') toggleEditor(event)
    else if (action === 'remove') {
      if (removable && removal) apply(removal)
    }
  }

  /** Chrome clicks a focused button when Space is let go. */
  function onkeyup(event: KeyboardEvent) {
    voices.sustain(holds(event))
    if (isRunKey(event)) event.preventDefault()
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen().catch(() => {})
  }

  let sleep: ReturnType<typeof setTimeout> | undefined
  /** Anything the user does: the buttons stay for 4 seconds more. */
  function wake() {
    awake = true
    clearTimeout(sleep)
    sleep = setTimeout(() => (awake = false), 4000)
  }

  function save() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([workspace.code], { type: 'text/javascript' }))
    link.download = filename
    link.click()
    URL.revokeObjectURL(link.href)
  }

  function load(next: string, file: string) {
    session.stop()
    session.forgetMix()
    pristine = next
    workspace.code = next
    workspace.history = []
    filename = file
    generation++
    workspace.refused = ''
    workspace.selected = []
    chosen = []
    void (AUTO_RUN ? session.run(next) : session.warmup(next))
  }

  onMount(() => {
    if (!AUTO_RUN) void session.warmup(workspace.code)
    wake()
    if (hello) say(hello)
    document.addEventListener('fullscreenchange', onfullscreen)
    addEventListener('hashchange', onhash)
    return () => {
      clearTimeout(sleep)
      document.removeEventListener('fullscreenchange', onfullscreen)
      removeEventListener('hashchange', onhash)
    }
  })

  function onfullscreen() {
    fullscreen = !!document.fullscreenElement
  }

  /** The user typed another address, or went back. */
  function onhash() {
    const to = wanted()
    const n = slotOfHash(to)
    if (n !== undefined) openSlot(n)
    else if (to in examples && to !== name) pick(to)
  }

  /** What a MIDI file may be told to keep of its notes: the menu goes through these. */
  const FIDELITIES = [1, 0.95, 0.9, 0.8]

  /** The examples as menus: a folder is a menu, and the files in it are its choices. */
  function exampleItems(): MenuItem[] {
    const root: MenuItem[] = []
    const folders = new Map<string, Extract<MenuItem, { kind: 'menu' }>>()
    for (const id of Object.keys(examples)) {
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
        active: id === name,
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

  /** The lines of the menu of the hexagon. */
  const menu = $derived<MenuItem[]>([
    {
      kind: 'menu',
      label: 'File',
      items: [
        { kind: 'action', label: 'New file', run: create },
        { kind: 'action', label: 'Open file…', run: () => fileInput?.click() },
        { kind: 'action', label: 'Save file', run: save },
      ],
    },
    {
      kind: 'menu',
      label: 'Local',
      items: [
        ...(slotList.length
          ? slotList.map(({ n, filename: file }) => ({
              kind: 'choice' as const,
              label: `#${n} ${file}`,
              active: n === slot,
              run: () => openSlot(n),
            }))
          : [{ kind: 'heading' as const, label: 'Nothing kept yet' }]),
        { kind: 'rule' },
        {
          kind: 'menu',
          label: 'Delete',
          items: slotList.length
            ? slotList.map(({ n, filename: file }) => ({
                kind: 'action' as const,
                label: `#${n} ${file}`,
                // the menu stays, to delete the next
                keep: true,
                run: () => deleteSlot(n),
              }))
            : [{ kind: 'heading' as const, label: 'Nothing to delete' }],
        },
      ],
    },
    { kind: 'menu', label: 'Examples', hint: hotkey('[', ']'), items: exampleItems() },
    { kind: 'rule' },
    {
      kind: 'menu',
      label: 'Run',
      items: [
        {
          kind: 'action',
          label: session.playing && !session.silent ? 'Stop' : 'Play',
          hint: hotkey('Space', 'Shift+Enter'),
          run: toggleRun,
        },
        { kind: 'rule' },
        {
          kind: 'check',
          label: 'Mute',
          hint: 'M',
          checked: muteState === 'on',
          disabled: !muteState,
          run: mute,
        },
        {
          kind: 'check',
          label: 'Solo',
          hint: 'S',
          checked: soloState === 'on',
          disabled: !soloState,
          run: solo,
        },
        {
          kind: 'check',
          label: 'Exclusive solo',
          checked: exclusiveSolo,
          run: () => (exclusiveSolo = !exclusiveSolo),
        },
      ],
    },
    {
      kind: 'menu',
      label: 'Edit',
      items: [
        {
          kind: 'action',
          label: 'Undo',
          hint: hotkey('Mod+Z'),
          disabled: !editing && !workspace.history.length,
          run: undo,
        },
        { kind: 'rule' },
        // the clipboard events of the browser do these, and there is nothing to click for them
        { kind: 'info', label: 'Copy', hint: hotkey('Mod+C') },
        { kind: 'info', label: 'Paste', hint: hotkey('Mod+V') },
        {
          kind: 'action',
          label: 'Delete',
          hint: hotkey('Delete'),
          disabled: !(removable && removal),
          run: () => removal && apply(removal),
        },
        { kind: 'rule' },
        {
          kind: 'action',
          label: 'Reset layout',
          run: () => void apply({ type: 'place', cells: {} }),
        },
        {
          kind: 'action',
          label: 'Optimize layout',
          disabled: !linked || (!!optimizing && !optimizing.done),
          run: startOptimizing,
        },
      ],
    },
    {
      kind: 'menu',
      label: 'View',
      items: [
        {
          kind: 'check',
          label: 'Editor',
          hint: 'Esc',
          checked: editing,
          run: () => ((editing = !editing), editing && void tick().then(() => editorView?.focus())),
        },
        {
          kind: 'check',
          label: 'Fullscreen',
          hint: 'F',
          checked: fullscreen,
          run: toggleFullscreen,
        },
        {
          kind: 'menu',
          label: 'Theme',
          hint: 'T',
          items: themeNames.map((id) => ({
            kind: 'choice' as const,
            label: id,
            active: id === theme,
            keep: true,
            run: () => (theme = id),
          })),
        },
        { kind: 'action', label: 'Reset view', run: () => view3d?.resetView() },
        { kind: 'rule' },
        {
          kind: 'menu',
          label: 'Nodes',
          items: [
            {
              kind: 'check',
              label: 'Collapsed',
              hint: 'C',
              checked: workspace.folded,
              run: () => workspace.toggleFold(),
            },
            { kind: 'check', label: 'Names', checked: names, run: () => (names = !names) },
            { kind: 'check', label: 'Types', checked: types, run: () => (types = !types) },
            {
              kind: 'check',
              label: 'Labels',
              hint: 'L',
              checked: labels,
              run: () => (labels = !labels),
            },
            { kind: 'check', label: 'Grid', hint: 'G', checked: grid, run: () => (grid = !grid) },
            // keep for debug
            // { kind: 'check', label: 'Balls', hint: 'B', checked: balls, run: () => (balls = !balls) },
            {
              kind: 'check',
              label: 'Wireframe',
              hint: 'W',
              checked: wireframe,
              run: () => (wireframe = !wireframe),
            },
            // keep for debug
            // {
            //   kind: 'check',
            //   label: 'Facing ports',
            //   hint: 'P',
            //   checked: facingPorts,
            //   run: () => (facingPorts = !facingPorts),
            // },
          ],
        },
        {
          kind: 'menu',
          label: 'Panels',
          items: [
            { kind: 'check', label: 'Show info', checked: info, run: () => (info = !info) },
            {
              kind: 'check',
              label: 'Show stereo',
              checked: showStereo,
              run: () => (showStereo = !showStereo),
            },
            {
              kind: 'check',
              label: 'Show history',
              checked: showHistory,
              run: () => (showHistory = !showHistory),
            },
            {
              kind: 'check',
              label: 'Show wave',
              checked: showWave,
              run: () => (showWave = !showWave),
            },
            {
              kind: 'check',
              label: 'Show spectrum',
              checked: showSpectrum,
              run: () => (showSpectrum = !showSpectrum),
            },
            {
              kind: 'check',
              label: 'Show loudness',
              checked: showLoudness,
              run: () => (showLoudness = !showLoudness),
            },
            {
              kind: 'check',
              label: 'Show midi',
              checked: showMidi,
              run: () => (showMidi = !showMidi),
            },
            { kind: 'check', label: 'Show FPS', checked: showFps, run: () => (showFps = !showFps) },
            {
              kind: 'check',
              label: 'Show agent session',
              checked: showAgent,
              run: () => (showAgent = !showAgent),
            },
          ],
        },
      ],
    },
    {
      kind: 'menu',
      label: 'Settings',
      items: [
        {
          kind: 'menu',
          label: 'MIDI import keeps',
          items: FIDELITIES.map((value) => ({
            kind: 'choice' as const,
            label: `${Math.round(value * 100)}% of the notes`,
            active: value === midiFidelity,
            keep: true,
            run: () => (midiFidelity = value),
          })),
        },
        {
          kind: 'check',
          label: 'Silent agent',
          checked: agentSilent,
          run: () => (agentSilent = !agentSilent),
        },
      ],
    },
    { kind: 'rule' },
    {
      kind: 'action',
      label: 'GitHub',
      run: () => window.open(REPOSITORY, '_blank', 'noopener'),
    },
  ])
  /** The groups of the menu of the add button, in order: the categories of the view. */
  const GROUP_TITLES: Partial<Record<CategoryName, string>> = {
    source: 'Sources',
    effect: 'Effects',
    misc: 'Miscellaneous',
    instrument: 'Instruments',
  }
  const menuGroups = Object.fromEntries(
    categoryNames.flatMap((category) => {
      const title = GROUP_TITLES[category]
      const types = [...nodeTypes, ...eventTypes, ...compositeTypes].filter(
        (type) => categoryOf(type) === category,
      )
      return title && types.length ? [[title, types]] : []
    }),
  ) as Record<string, readonly (NodeType | EventType | CompositeType)[]>
  const labelOf = (type: string) => type.replace(/Node$/, '')

  /** The lines of the menu of the add button: the node types that can be added. */
  const additions = $derived<MenuItem[] | undefined>(
    editor
      ? Object.entries(menuGroups).flatMap(([group, types], i): MenuItem[] => [
          ...(i ? [{ kind: 'rule' as const }] : []),
          { kind: 'heading', label: group },
          ...types
            .toSorted((x, y) => labelOf(x).localeCompare(labelOf(y)))
            .map((type) => ({
              kind: 'action' as const,
              label: labelOf(type),
              run: () => addNode(type),
            })),
        ])
      : undefined,
  )
  let fileInput = $state<HTMLInputElement>()

  /** The card of a MIDI file that was dropped, while there is one. */
  let importing = $state<ImportState>()
  let importRun: Running | undefined
  /** How many clips the import wrote to the code, and why it could not. */
  let importWritten = $state<number>()
  let importRefused = $state('')
  /** What is said over the window while a file is dragged over what takes it; empty when none. */
  let dropHint = $state('')

  /** Where the 3D view can be seen from: the code, when it is shown, covers the left of it. */
  const sceneLeft = $derived(editing ? panel : 0)

  /**
   * A file over the page. A MIDI file is for the 3D view and only for what the code leaves free
   * of it, and a script replaces the code there. Over the code the editor takes what it wants
   * (`dropIntoEditor` of Monaco), except a MIDI file, whose bytes are of no use in a text.
   * Gives what the page takes from this drag.
   */
  function overFile(event: DragEvent) {
    const kind = droppedKind(event.dataTransfer)
    if (!kind) return
    if (event.clientX >= sceneLeft) {
      event.preventDefault()
      return kind
    }
    if (kind !== 'midi') return
    event.preventDefault()
    event.stopPropagation()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
  }

  function ondragover(event: DragEvent) {
    const kind = overFile(event)
    dropHint =
      kind === 'midi'
        ? 'Drop a MIDI file to import it as clips'
        : kind === 'js'
          ? 'Drop a JS file to replace the code'
          : kind
            ? 'Drop a MIDI file to import it as clips, or a JS file to replace the code'
            : ''
  }

  function ondragleave(event: DragEvent) {
    // out of the window, not over one of its parts
    if (!event.relatedTarget) dropHint = ''
  }

  function ondrop(event: DragEvent) {
    dropHint = ''
    const kind = overFile(event)
    if (!kind) return
    const files = [...(event.dataTransfer?.files ?? [])]
    const midi = files.find((f) => isMidiName(f.name))
    const script = files.find((f) => isScriptName(f.name))
    if (midi) void importMidi(midi)
    else if (script) void replaceCode(script)
  }

  /** A script file in place of the code, as when it is opened with the menu. */
  async function replaceCode(file: File) {
    begin(await file.text(), file.name, 'file', 'Opened file')
  }

  /** Reads a MIDI file in the background, and writes its clips to the code when they are ready. */
  async function importMidi(file: File) {
    importRun?.cancel()
    importWritten = undefined
    importRefused = ''
    const running = (importRun = importFile(file, midiFidelity, (state) => (importing = state)))
    const result = await running.done
    if (!result || importRun !== running) return
    // an edit needs the graph of the code as it is now
    if (!session.ready || workspace.edited || session.source === undefined)
      await session.warmup(workspace.code, true)
    if (importRun !== running) return
    const clips = result.clips.map(({ name, pattern }) => ({ name, pattern }))
    if (workspace.apply({ type: 'importClips', cps: result.cps, clips }))
      importWritten = clips.length
    else importRefused = workspace.refused || 'the code has to run without errors first'
  }

  function closeImport() {
    importRun?.cancel()
    importRun = importing = importWritten = undefined
    importRefused = ''
  }

  async function open(input: HTMLInputElement) {
    const file = input.files?.[0]
    if (!file) return
    begin(await file.text(), file.name, 'file', 'Opened file')
    input.value = ''
  }
</script>

<svelte:window
  ondragovercapture={ondragover}
  {ondragleave}
  ondropcapture={ondrop}
  {oncopy}
  {onpaste}
  {onkeydown}
  {onkeyup}
  onpointerdowncapture={touch}
  onblur={() => voices.sustain(false)}
  onpointermove={wake}
  onpointerdown={wake}
  onwheel={wake}
  onkeydowncapture={wake}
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
    facingPorts,
    theme,
    title:
      slot !== undefined ? `Local #${slot}: ${filename}` : name ? `Example: ${name}` : filename,
    hud: showFps && (awake || menuOpen),
    faded: !awake && !menuOpen,
    inset: editing ? panel : 0,
    names,
    types,
    labels,
    classLabels: classNames,
    connectable: !!editor,
    unwired,
    muted: marks3d.muted,
    silenced: marks3d.silenced,
    soloed: marks3d.soloed,
    closed: marks3d.closed,
  }}
  live={session.live}
  onconnect={(from, to, param) => apply({ type: 'connect', from, to, param })}
  onselect={select}
  onmove={(cells) => apply({ type: 'place', cells })}
  onpreview={(node, param, value) => editor?.preview(node, param, value)}
  onedit={(node, param, value) => {
    chosen.push({ type: 'setParam', node, param, value })
    write()
  }}
  onprop={(node, prop, value) =>
    node.startsWith('monitor:')
      ? apply({ type: 'setProp', node, prop: 'mode', value })
      : prop === 'thru' || node.startsWith('clip:')
        ? apply({ type: 'setProp', node, prop, value })
        : /^midi(out)?:/.test(node)
          ? void chooseMidi(node)
          : prop === 'device'
            ? void chooseOutput()
            : editor?.edit({ type: 'setProp', node, prop, value })}
  onplay={(node, note) => {
    noteLog.on(node, note)
    voices.down(`${node} ${note}`, playedBy(node), note)
  }}
  onrelease={(node, note) => {
    noteLog.off(node, note)
    voices.up(`${node} ${note}`)
  }}
  onclip={(node) => {
    const clip = session.live[node]?.clip
    if (clip)
      session.clip(clip.id, clip.state === 'playing' || clip.state === 'queued' ? 'stop' : 'start')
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
        {theme}
        bind:this={editorView}
        value={workspace.code}
        {generation}
        {marks}
        onchange={(next) => (workspace.code = next)}
        onescape={() => (editing = false)}
        onrun={toggleRun}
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

{#if confirming}
  <div
    class="outputs"
    role="alertdialog"
    aria-label="output device"
    style:--back={themeOf(theme).background}
    style:--text={themeOf(theme).text}
    style:--line={themeOf(theme).grid}
  >
    <p>
      <strong>{confirming}</strong> needs a less isolated code sandbox. Scripts that import code
      from internet URLs could then read what is saved in <strong>{location.host}</strong>. Fine for
      your own scripts, risky for others'.
    </p>
    <p>Choose the default device to get the secure code sandbox back. Your code runs again.</p>
    <hr />
    <div class="row">
      <button role="menuitem" onclick={() => useOutput(confirming!)}>
        Lower security, use this device
      </button>
      <button role="menuitem" class="close" onclick={() => (confirming = undefined)}>Cancel</button>
    </div>
  </div>
{:else if midiDevices}
  <div
    class="outputs"
    role="menu"
    aria-label="MIDI device"
    style:--back={themeOf(theme).background}
    style:--text={themeOf(theme).text}
    style:--line={themeOf(theme).grid}
  >
    {#each ['', ...midiDevices.names] as device (device)}
      <button
        role="menuitem"
        class:on={device === midiDevices.chosen}
        onclick={() => useMidi(midiDevices!.node, device)}
      >
        {device || 'All devices'}
      </button>
    {/each}
    {#if midiDevices.chosen && !midiDevices.names.includes(midiDevices.chosen)}
      <button
        role="menuitem"
        class="on"
        onclick={() => useMidi(midiDevices!.node, midiDevices!.chosen)}
      >
        {midiDevices.chosen} (not connected)
      </button>
    {/if}
    <button role="menuitem" class="close" onclick={() => (midiDevices = undefined)}>Cancel</button>
  </div>
{:else if outputs}
  <div
    class="outputs"
    role="menu"
    aria-label="output device"
    style:--back={themeOf(theme).background}
    style:--text={themeOf(theme).text}
    style:--line={themeOf(theme).grid}
  >
    {#each outputs as device (device.id)}
      <button
        role="menuitem"
        class:on={device.label === (output ?? '') || (!output && device.id === 'default')}
        onclick={() => chooseDevice(device.id === 'default' ? '' : device.label)}
      >
        {device.label}
      </button>
    {/each}
    <button role="menuitem" class="close" onclick={() => (outputs = undefined)}>Cancel</button>
  </div>
{/if}

<input
  bind:this={fileInput}
  type="file"
  accept=".js"
  hidden
  onchange={(e) => open(e.currentTarget)}
/>

{#if optimizing}
  <Optimizer
    run={optimizing}
    theme={themeOf(theme)}
    left={editing ? panel : 0}
    oncancel={cancelOptimizing}
    onclose={optimizing.error ? cancelOptimizing : closeOptimized}
    faded={!awake && !menuOpen}
  />
{/if}
{#if info && lead !== undefined}
  <Info
    graph={shown}
    live={session.live}
    id={lead}
    theme={themeOf(theme)}
    kept={whyKept}
    faded={!awake && !menuOpen}
  />
{/if}
{#if scoped && lead !== undefined && (leadData || midiLead)}
  <Scopes
    data={leadData}
    midi={midiLead === undefined
      ? undefined
      : { log: () => noteLog.of(midiLead), now: noteLog.now }}
    theme={themeOf(theme)}
    show={{
      wave: showWave && !!leadData,
      history: showHistory && !!leadData,
      spectrum: showSpectrum && !!leadData,
      stereo: showStereo && !!leadData,
      loudness: showLoudness && !!leadData,
      midi: midiLead !== undefined,
    }}
    inset={editing ? panel : 0}
    left={(editing ? panel : 0) + (showFps ? 64 : 0)}
    right={12 + (5 + (workspace.selected.length ? 1 : 0)) * 56 - 8}
    faded={false}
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
  playing={session.playing && !session.silent}
  faded={!awake}
  items={menu}
  {additions}
  {removable}
  removeTitle={whyKept ? `Cannot remove: ${whyKept}` : 'Remove'}
  selected={workspace.selected.length > 0}
  mute={muteState}
  solo={soloState}
  onmute={mute}
  onsolo={solo}
  onrun={() => session.run(workspace.code)}
  onstop={() => session.stop()}
  onremove={() => removal && apply(removal)}
  onmenu={(open) => (menuOpen = open)}
/>

<div
  class="notes"
  style:--warn={themeOf(theme).warn}
  style:--back={themeOf(theme).background}
  style:--line={themeOf(theme).grid}
>
  {#if unavailable}<span class="note">3D view unavailable: {unavailable}</span>{/if}
  {#if agentBusy > 0}<span class="note" data-agent-busy>An AI agent is working…</span>{/if}
  {#if session.errors.length && !editing}<span class="note">
      {session.errors.length} error{session.errors.length > 1 ? 's' : ''}: press Esc
    </span>{/if}
  {#if notice}<span class="note" data-note="notice">{notice}</span>{/if}
  {#if workspace.refused}<span class="note" data-note="refused">Not done: {workspace.refused}</span>
  {:else if block.error}<span class="note">{block.error}</span>
  {:else if edited}<span class="note">Code changed: run again to update the graph.</span>
  {:else if session.pending}<span class="note">Run again to hear all changes.</span>{/if}
</div>

{#if importing}
  <ImportCard
    state={importing}
    written={importWritten}
    refused={importRefused}
    back={themeOf(theme).background}
    text={themeOf(theme).text}
    line={themeOf(theme).grid}
    accent={themeOf(theme).categories.misc.ring}
    oncancel={() => importRun?.cancel()}
    onclose={closeImport}
  />
{/if}

{#if showAgent}
  <AgentSession
    back={themeOf(theme).background}
    text={themeOf(theme).text}
    line={themeOf(theme).grid}
    onclose={() => (showAgent = false)}
  />
{/if}

{#if dropHint}
  <div
    class="drop-hint"
    data-drop-hint
    style:left="{sceneLeft ? sceneLeft + 1 : 0}px"
    style:--back={themeOf(theme).background}
    style:--text={themeOf(theme).text}
    style:--line={themeOf(theme).grid}
  >
    {dropHint}
  </div>
{/if}

{#if session.loading}
  {@const { found, expected } = session.loading}
  <div class="loading" data-note="loading" style:--dim={themeOf(theme).background}>
    <Loader accent={themeOf(theme).categories.misc.ring} dim={themeOf(theme).grid} />
    <!-- not to be seen, but there to be read -->
    <span class="reader">{expected ? `${found} of ${expected} nodes` : 'Loading…'}</span>
  </div>
{/if}

<style>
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
  .outputs {
    position: absolute;
    top: 50%;
    left: 50%;
    z-index: 20;
    transform: translate(-50%, -50%);
    display: flex;
    flex-direction: column;
    min-width: 260px;
    max-height: 70vh;
    overflow: auto;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--back);
    color: var(--text);
    font-size: 13px;
    letter-spacing: 0;
  }
  .outputs hr {
    width: 100%;
    margin: 4px 0 6px;
    border: 0;
    border-top: 1px solid var(--line);
  }
  .outputs .row {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
  }
  .outputs p {
    max-width: 340px;
    margin: 6px 10px 10px;
    line-height: 1.4;
  }
  .outputs button {
    padding: 6px 10px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .outputs button:hover,
  .outputs .on {
    background: color-mix(in srgb, currentColor 15%, transparent);
  }
  .outputs .close {
    opacity: 0.6;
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
  .note {
    padding: 12px 20px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: color-mix(in srgb, var(--back) 85%, transparent);
    color: var(--warn);
    line-height: 1.4;
  }
  main {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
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
