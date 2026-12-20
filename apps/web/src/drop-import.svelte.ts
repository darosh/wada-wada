// Files dropped on the page: a MIDI file becomes clips in the code, a script replaces the code.

import {
  droppedKind,
  importFile,
  isMidiName,
  isScriptName,
  type ImportState,
  type Running,
} from './midi-import/client.ts'
import type { Session } from './session.svelte.ts'
import type { Workspace } from './workspace.svelte.ts'

export interface DropContext {
  session: Session
  workspace: Workspace
  /** How far from the left of the window the 3D view can be seen: the code covers the rest. */
  sceneLeft: () => number
  /** How much of the notes of a MIDI file must stay. */
  fidelity: () => number
  /** Puts a script in place of the code. */
  replace: (code: string, file: string) => void
}

export class DropImport {
  /** The card of a MIDI file that was dropped, while there is one. */
  importing = $state<ImportState>()
  /** How many clips the import wrote to the code, and why it could not. */
  written = $state<number>()
  refused = $state('')
  /** What is said over the window while a file is dragged over what takes it; empty when none. */
  hint = $state('')

  #run: Running | undefined
  readonly #c: DropContext

  constructor(context: DropContext) {
    this.#c = context
  }

  /**
   * A file over the page. A MIDI file is for the 3D view and only for what the code leaves free
   * of it, and a script replaces the code there. Over the code the editor takes what it wants
   * (`dropIntoEditor` of Monaco), except a MIDI file, whose bytes are of no use in a text.
   * Gives what the page takes from this drag.
   */
  #over(event: DragEvent) {
    const kind = droppedKind(event.dataTransfer)
    if (!kind) return
    if (event.clientX >= this.#c.sceneLeft()) {
      event.preventDefault()
      return kind
    }
    if (kind !== 'midi') return
    event.preventDefault()
    event.stopPropagation()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
  }

  ondragover = (event: DragEvent) => {
    const kind = this.#over(event)
    this.hint =
      kind === 'midi'
        ? 'Drop a MIDI file to import it as clips'
        : kind === 'js'
          ? 'Drop a JS file to replace the code'
          : kind
            ? 'Drop a MIDI file to import it as clips, or a JS file to replace the code'
            : ''
  }

  ondragleave = (event: DragEvent) => {
    // out of the window, not over one of its parts
    if (!event.relatedTarget) this.hint = ''
  }

  ondrop = (event: DragEvent) => {
    this.hint = ''
    const kind = this.#over(event)
    if (!kind) return
    const files = [...(event.dataTransfer?.files ?? [])]
    const midi = files.find((f) => isMidiName(f.name))
    const script = files.find((f) => isScriptName(f.name))
    if (midi) void this.importMidi(midi)
    else if (script) void this.replaceCode(script)
  }

  /** A script file in place of the code, as when it is opened with the menu. */
  async replaceCode(file: File) {
    this.#c.replace(await file.text(), file.name)
  }

  /** Reads a MIDI file in the background, and writes its clips to the code when they are ready. */
  async importMidi(file: File) {
    const { session, workspace } = this.#c
    this.#run?.cancel()
    this.written = undefined
    this.refused = ''
    const running = (this.#run = importFile(
      file,
      this.#c.fidelity(),
      (state) => (this.importing = state),
    ))
    const result = await running.done
    if (!result || this.#run !== running) return
    // an edit needs the graph of the code as it is now
    if (!session.ready || workspace.edited || session.source === undefined)
      await session.warmup(workspace.code, true)
    if (this.#run !== running) return
    const clips = result.clips.map(({ name, pattern }) => ({ name, pattern }))
    if (workspace.apply({ type: 'importClips', cps: result.cps, clips }))
      this.written = clips.length
    else this.refused = workspace.refused || 'the code has to run without errors first'
  }

  cancel = () => this.#run?.cancel()

  close = () => {
    this.#run?.cancel()
    this.#run = this.importing = this.written = undefined
    this.refused = ''
  }
}
