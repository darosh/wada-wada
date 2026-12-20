// Where the sound and the MIDI of the page go: the choice of an output device, and of the device
// of a MIDI node. What is chosen shows as cards (`DeviceMenus.svelte`) until it is done.

import type { Edit } from '@wada-wada/graph'
import { deviceNames, hasMidi } from './midi.ts'
import { recallOutput, rememberOutput } from './preferences.ts'
import type { Session } from './session.svelte.ts'
import type { Workspace } from './workspace.svelte.ts'

export class Devices {
  /** The name of the output device the user chose, kept for the next visit. */
  output = $state<string | undefined>()
  /** The output devices to choose from, while the card is open. */
  outputs = $state.raw<{ id: string; label: string }[]>()
  /** The device that waits for the user to accept what it costs. */
  confirming = $state<string>()
  /** The MIDI devices to choose from for a node, while the card is open. */
  midiDevices = $state.raw<{ node: string; names: string[]; chosen: string }>()

  readonly #session: Session
  readonly #workspace: Workspace
  readonly #apply: (edit: Edit) => boolean

  constructor(session: Session, workspace: Workspace, apply: (edit: Edit) => boolean) {
    this.#session = session
    this.#workspace = workspace
    this.#apply = apply
    const saved = recallOutput()
    this.output = saved
    session.sink = saved ?? ''
  }

  /** Closes the card that is open. */
  cancel = () => {
    if (this.confirming) this.confirming = undefined
    else if (this.midiDevices) this.midiDevices = undefined
    else this.outputs = undefined
  }

  /** Moves the sound to a device by its name, and keeps the choice for the next visit. */
  useOutput = async (label: string) => {
    const session = this.#session
    this.outputs = undefined
    this.confirming = undefined
    // to or from the default device the sandbox must be made again: only one that has
    // the origin of the page can use a device
    const again = !!label !== !!session.sink
    const why = again ? undefined : await session.setSink(label)
    if (why) {
      this.#workspace.refused = why
      return
    }
    this.output = label || undefined
    rememberOutput(this.output)
    if (again) {
      session.sink = label
      if (session.playing) void session.run(this.#workspace.code, true)
    }
  }

  /** A device asks for a sandbox that shares the origin of the page: the user must agree. */
  chooseDevice = (label: string) => {
    if (label && !this.#session.sink) this.confirming = label
    else void this.useOutput(label)
  }

  /**
   * Lets the user choose the output device of the sound. Chrome has no picker of its
   * own yet, so the names come from the list of devices, which needs the permission for
   * the microphone once: without it the browser gives no names.
   */
  async chooseOutput() {
    const workspace = this.#workspace
    workspace.refused = ''
    const media = navigator.mediaDevices as MediaDevices & {
      selectAudioOutput?: () => Promise<{ deviceId: string; label: string }>
    }
    try {
      if (media.selectAudioOutput) {
        return this.chooseDevice((await media.selectAudioOutput()).label)
      }
      if (!media.enumerateDevices) throw new Error('page is not secure, no output can be chosen')
      let found = await media.enumerateDevices()
      if (found.some((d) => d.kind === 'audiooutput' && !d.label)) {
        const stream = await media.getUserMedia({ audio: true })
        for (const track of stream.getTracks()) track.stop()
        found = await media.enumerateDevices()
      }
      this.outputs = found
        .filter((d) => d.kind === 'audiooutput')
        .map((d) => ({ id: d.deviceId, label: d.label }))
    } catch (error) {
      // closing the picker is no error
      if ((error as Error).name !== 'NotAllowedError') workspace.refused = (error as Error).message
      else if (!media.selectAudioOutput)
        workspace.refused = 'allow the microphone to list output devices'
    }
  }

  /** Lets the user choose the device of a MIDI node, or all of them. */
  async chooseMidi(node: string) {
    const workspace = this.#workspace
    workspace.refused = ''
    if (!hasMidi()) {
      workspace.refused = 'this browser has no MIDI: Safari and the browsers of the iPad do not'
      return
    }
    try {
      const access = await navigator.requestMIDIAccess()
      const out = node.startsWith('midiout:')
      const names = deviceNames(out ? access.outputs : access.inputs)
      const chosen = this.#session.graph.nodes.find((n) => n.id === node)?.event
      this.midiDevices = {
        node,
        names,
        chosen: chosen?.kind === 'midi' || chosen?.kind === 'midiOut' ? chosen.device : '',
      }
    } catch (error) {
      workspace.refused = (error as Error).message || 'MIDI is not allowed'
    }
  }

  useMidi = (node: string, device: string) => {
    this.midiDevices = undefined
    this.#apply({ type: 'setProp', node, prop: 'device', value: device })
  }
}
