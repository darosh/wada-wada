<script lang="ts">
  // The code, in Monaco, which is loaded when the editor is first shown.
  import { splitFiles } from '@wada-wada/graph'
  import { themeOf, type ThemeName } from '@wada-wada/ui-3d'
  import { onMount, untrack } from 'svelte'
  import Loader from './Loader.svelte'
  import type * as Monaco from 'monaco-editor'

  interface Props {
    value: string
    /** Changes when `value` is another document, not an edit of the same one. */
    generation: number
    /** Pieces to mark, the first one is scrolled to. */
    marks: { start: number; end: number }[]
    /** A text to type over: it is selected, and not only marked. */
    pick?: { start: number; end: number }
    /** It is on screen: from the first time on, Monaco is there. */
    shown: boolean
    /** The autopilot plays: the code scrolls slowly to what it selects. */
    gliding?: boolean
    theme: ThemeName
    onchange: (value: string) => void
    oncursor: (position: number) => void
    /** Escape, when the editor has nothing of its own to close. */
    onescape: () => void
    /** Shift+Enter: run, or stop what runs. */
    onrun: () => void
    /** Put what was typed in place on what plays. */
    onapply: () => void
  }
  let {
    value,
    generation,
    marks,
    pick,
    shown,
    gliding = false,
    theme,
    onchange,
    oncursor,
    onescape,
    onrun,
    onapply,
  }: Props = $props()

  type Loaded = {
    library: typeof import('./monaco.ts')
    editor: Monaco.editor.IStandaloneCodeEditor
    marked: Monaco.editor.IEditorDecorationsCollection
  }

  /** Frames that the lines are not drawn again, once the tokenizer is there, before the code is shown. */
  const QUIET_FRAMES = 12
  /** The most frames the code is kept hidden, if the lines never settle. */
  const MAX_WAIT_FRAMES = 48

  /** Lines kept above the code brought into view, for the sticky lines of its nesting to sit in. */
  const SCROLL_HEADROOM = 5
  /** Under the autopilot the jumps are glided slower than Monaco's own smooth scroll, fixed at 125 ms. */
  const GLIDE_MS = 700

  /** Progress 0..1 in time to progress 0..1 in distance: in-out cubic, soft start and stop. */
  const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

  let glide = 0
  function glideTo(editor: Monaco.editor.IStandaloneCodeEditor, target: number, slow: boolean) {
    cancelAnimationFrame(glide)
    if (!slow) return editor.setScrollTop(target, 0)
    const from = editor.getScrollTop()
    if (Math.abs(target - from) < 2) return
    const began = performance.now()
    let set = from
    const step = (now: number) => {
      // the user took the scroll over with the wheel or the bar
      if (gone || Math.abs(editor.getScrollTop() - set) > 2) return
      const t = Math.min(1, (now - began) / GLIDE_MS)
      set = from + (target - from) * ease(t)
      editor.setScrollTop(set, 1)
      if (t < 1) glide = requestAnimationFrame(step)
    }
    glide = requestAnimationFrame(step)
  }

  let host: HTMLDivElement
  let loaded = $state.raw<Loaded>()
  let failed = $state('')
  let loading = false
  let gone = false
  /** The cursor is to go to the editor once it is there. */
  let wanted = false

  /** Scrolls so that the lines of the ranges are seen, if they are not, with the start first. */
  function bringIntoView(
    editor: Monaco.editor.IStandaloneCodeEditor,
    monaco: Loaded['library']['monaco'],
    found: Monaco.Range[],
    slow: boolean,
  ) {
    const first = Math.min(...found.map((range) => range.startLineNumber))
    const last = Math.max(...found.map((range) => range.endLineNumber))
    const lineHeight = editor.getOption(monaco.editor.EditorOption.lineHeight)
    // the sticky lines cover the top of the view, whatever is under them is not seen
    const covered = host.querySelector<HTMLElement>('.sticky-widget')?.offsetHeight ?? 0
    const scrollTop = editor.getScrollTop()
    const [from, to] = [scrollTop + covered, scrollTop + editor.getLayoutInfo().height]
    const top = editor.getTopForLineNumber(first)
    const bottom = editor.getBottomForLineNumber(last)
    const seen = top >= from && bottom <= to
    // taller than the view: the start of it is enough
    const tall = bottom - top > to - from - SCROLL_HEADROOM * lineHeight
    if (!(seen || (tall && top >= from && top < to))) {
      const headroom = SCROLL_HEADROOM * lineHeight
      // all of it fits: no more than needed to bring it in, else its start goes to the top
      const target = tall
        ? top - headroom
        : top < from
          ? top - headroom
          : bottom - editor.getLayoutInfo().height + 2 * lineHeight
      glideTo(editor, Math.max(0, target), slow)
    }
  }

  /** Whether Monaco is there to take keys. */
  export function ready() {
    return !!loaded
  }

  /** Takes back the last edit of the text, typed or made in 3D. */
  export function undo() {
    loaded?.editor.focus()
    loaded?.editor.trigger('menu', 'undo', null)
  }

  export function focus() {
    wanted = true
    loaded?.editor.focus()
  }

  /** What Escape has to close first. */
  const busy = [
    'suggestWidgetVisible',
    'findWidgetVisible',
    'renameInputVisible',
    'parameterHintsVisible',
    'editorHasSelection',
    'editorHasMultipleSelections',
    'inSnippetMode',
  ]

  /** The most of a file that is put in the code, in bytes. */
  const MAX_DROPPED = 1024 * 1024

  /** Monaco has had the frames to settle, and is shown. */
  let settled = $state(false)

  async function load() {
    loading = true
    const library = await import('./monaco.ts')
    if (gone) return
    const { monaco } = library
    library.paint(untrack(() => theme))
    // a file name of its own: without an extension TypeScript has to guess what kind of file it reads
    const model = monaco.editor.createModel(
      untrack(() => value),
      'typescript',
      monaco.Uri.parse('file:///main.ts'),
    )
    const editor = monaco.editor.create(host, {
      model,
      automaticLayout: true,
      fontSize: 12,
      minimap: { enabled: false },
      wordWrap: 'on',
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      overviewRulerLanes: 0,
      // its colours are of no theme
      bracketPairColorization: { enabled: false },
      // menus and hints are not cut off at the edge of the panel
      fixedOverflowWidgets: true,
      // a file or text let go over the code is put in at that place
      dropIntoEditor: { enabled: true },
    })
    editor.onDidChangeModelContent(() => onchange(editor.getValue()))
    // only the user moving the cursor, not typing or loading a document
    editor.onDidChangeCursorPosition((event) => {
      if (event.reason !== monaco.editor.CursorChangeReason.Explicit) return
      oncursor(editor.getModel()!.getOffsetAt(event.position))
    })
    editor.addCommand(
      monaco.KeyCode.Escape,
      () => {
        ;(document.activeElement as HTMLElement | null)?.blur()
        onescape()
      },
      busy.map((context) => `!${context}`).join(' && '),
    )
    // Run and stop while typing, as Shift+Enter does outside the code. Space is a letter here,
    // and Ctrl/Cmd+S (save page) and Ctrl/Cmd+. (quick fix) are taken. Monaco only uses
    // Shift+Enter to take a suggestion the other way and in the find box.
    editor.addCommand(
      monaco.KeyMod.Shift | monaco.KeyCode.Enter,
      onrun,
      '!suggestWidgetVisible && !findInputFocussed',
    )
    // applies what was typed, in place of Monaco's "insert line below"
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, onapply)
    // Files let go over the code are put in as text, at the line under the pointer. Monaco's
    // own way is the path of the file, or a blocked address: so the page takes files, and text
    // that is dragged is left to Monaco. Taken before Monaco sees it.
    host.addEventListener(
      'drop',
      (event) => {
        const files = [...(event.dataTransfer?.files ?? [])]
        if (!files.length) return
        event.preventDefault()
        event.stopPropagation()
        void (async () => {
          const texts: string[] = []
          for (const file of files) {
            // a file of bytes is not text, and a huge one is not a script
            if (file.size > MAX_DROPPED) continue
            const text = await file.text()
            if (!text.includes('\0')) texts.push(text)
          }
          let text = texts.join('\n')
          if (!text || gone) return
          const at =
            editor.getTargetAtClientPoint(event.clientX, event.clientY)?.position ??
            editor.getPosition()
          if (!at) return
          // at the start of a line, the line that was there goes on after the file
          if (at.column === 1 && !text.endsWith('\n')) text += '\n'
          editor.executeEdits('file-drop', [
            {
              range: new monaco.Range(at.lineNumber, at.column, at.lineNumber, at.column),
              text,
              forceMoveMarkers: true,
            },
          ])
          editor.focus()
        })()
      },
      true,
    )
    loaded = { library, editor, marked: editor.createDecorationsCollection() }
    // tests read and write the code with it, and see what is marked as wrong
    Object.assign(host, { editor, markers: () => monaco.editor.getModelMarkers({}) })
    if (wanted) editor.focus()
    // The first paint is plain text, then partly coloured, as the lazily loaded tokenizer arrives
    // and runs. The code stays hidden, with the loader, until the tokenizer is there and the lines
    // have been drawn with it and stop changing. Monaco has no event for either: its tokenizer
    // tells plain text from a sample, and it draws the lines again when their tokens change.
    const tokenized = () => monaco.editor.tokenize('const a = 1', 'javascript')[0]!.length > 1
    let quiet = 0
    const drawn = new MutationObserver(() => (quiet = 0))
    drawn.observe(host.querySelector('.view-lines') ?? host, { childList: true, subtree: true })

    for (let frame = 0; frame < MAX_WAIT_FRAMES && !gone; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      if (tokenized() && ++quiet >= QUIET_FRAMES) break
    }

    drawn.disconnect()
    settled = !gone
  }

  // closed again before it was there: it must not take the keys once it is
  $effect(() => {
    if (!shown) wanted = false
  })

  $effect(() => {
    if (shown && !loading) load().catch((error) => (failed = String(error)))
  })

  onMount(() => () => {
    gone = true
    cancelAnimationFrame(glide)
    // the editor first: a frame still to be drawn would draw a model that is gone
    const model = loaded?.editor.getModel()
    loaded?.editor.dispose()
    model?.dispose()
  })

  $effect(() => loaded?.library.paint(theme))

  // a document with a TypeScript file in it is AssemblyScript: its types are there
  const assembly = $derived(splitFiles(value).some((s) => s.file.endsWith('.ts')))
  $effect(() => {
    const on = assembly
    // the editor works without these types: a failure is not shown in its place
    loaded?.library.assemblyScript(on).catch((error) => console.warn(error))
  })

  let opened = untrack(() => generation)
  $effect(() => {
    // read before the editor is there too, so that a change of either is seen
    const [next, document] = [value, generation]
    if (!loaded) return
    const model = loaded.editor.getModel()!
    const old = model.getValue()
    const other = document !== opened
    opened = document
    if (next === old) return
    // only the part that differs, so the cursor stays and undo is one step
    let from = 0
    while (from < old.length && old[from] === next[from]) from++
    let same = 0
    const most = Math.min(old.length, next.length) - from
    while (same < most && old.at(-1 - same) === next.at(-1 - same)) same++
    const [start, end] = [model.getPositionAt(from), model.getPositionAt(old.length - same)]
    const range = new loaded.library.monaco.Range(
      start.lineNumber,
      start.column,
      end.lineNumber,
      end.column,
    )
    model.pushStackElement()
    model.pushEditOperations(
      [],
      [{ range, text: next.slice(from, next.length - same) }],
      () => null,
    )
    model.pushStackElement()
    // another document starts at its top
    if (other) loaded.editor.setScrollTop(0)
  })

  let revealed = ''
  let was = ''
  $effect(() => {
    const found = marks
    // after the text that they are of
    void value
    if (!loaded) return
    const { editor, marked, library } = loaded
    const model = editor.getModel()!
    const length = model.getValueLength()
    // pieces that touch or overlap are one, or the mark would be cut at each of them
    const joined: { start: number; end: number }[] = []
    for (const m of found.filter((m) => m.end <= length).toSorted((a, b) => a.start - b.start)) {
      const last = joined.at(-1)
      if (last && m.start <= last.end) last.end = Math.max(last.end, m.end)
      else joined.push({ start: m.start, end: m.end })
    }
    const ranges = joined.map((m) => {
      const [start, end] = [model.getPositionAt(m.start), model.getPositionAt(m.end)]
      return {
        start: m.start,
        range: new library.monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column),
      }
    })
    marked.set(ranges.map(({ range }) => ({ range, options: { inlineClassName: 'linked' } })))
    const key = ranges.map((m) => m.start).join()
    // the text of a tip is selected, once each time it is picked
    const picked = pick && length >= pick.end ? `${pick.start}` : ''
    if (pick && picked && picked !== was) {
      const [start, end] = [model.getPositionAt(pick.start), model.getPositionAt(pick.end)]
      // a cursor that is already in the text is what picked the tip: it stays where it is
      const cursor = editor.getSelection()
      const inside =
        !!cursor &&
        model.getOffsetAt(cursor.getStartPosition()) >= pick.start &&
        model.getOffsetAt(cursor.getEndPosition()) <= pick.end
      const range = new library.monaco.Range(
        start.lineNumber,
        start.column,
        end.lineNumber,
        end.column,
      )
      // and while the code has the focus, the user is moving in it (with shift, a selection that
      // reaches into the text from outside is not inside it, but still not to be replaced)
      if (!inside && !editor.hasTextFocus()) {
        editor.setSelection(range)
        editor.revealRangeInCenterIfOutsideViewport(range)
      }
    }
    was = picked
    // A selection made in the code stays where it is: the user is looking at it. One made in 3D
    // leaves the code alone while its first line is in view, or else brings that line to the top.
    if (ranges[0] && key !== revealed && !editor.hasTextFocus()) {
      bringIntoView(
        editor,
        library.monaco,
        ranges.map(({ range }) => range),
        gliding,
      )
    }
    revealed = key
  })

  const colors = $derived(themeOf(theme))
</script>

<div
  class="editor"
  style:--text={colors.text}
  style:--line={colors.grid}
  style:--accent={colors.categories.misc.ring}
>
  <div class={['host', { hidden: !settled }]} bind:this={host}></div>
  {#if !settled}
    <div
      class={['wait', { shown }]}
      data-note="editor"
      role="status"
      aria-label={failed ? undefined : 'Loading editor'}
    >
      {#if failed}
        The editor did not load: {failed}
      {:else}
        <Loader accent={colors.categories.misc.ring} dim={colors.grid} />
      {/if}
    </div>
  {/if}
</div>

<style>
  .editor,
  .host {
    height: 100%;
    min-height: 0;
  }
  .editor {
    position: relative;
  }
  .hidden {
    visibility: hidden;
  }
  .wait {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 12px;
    font-size: 13px;
    color: var(--text);
  }
  /* as the loader over the 3D view: a load that is quick is not to flash it. Started when the
     editor is shown: it is there, hidden, from the start of the page */
  .wait.shown {
    animation: appear 0.4s ease-out 0.3s backwards;
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
  /* a background only: an outline would be drawn around each piece that the tokens cut it in */
  .host :global(.linked) {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    border-top: 1px solid color-mix(in srgb, var(--accent) 100%, transparent);
    border-bottom: 1px solid color-mix(in srgb, var(--accent) 100%, transparent);
  }
</style>
