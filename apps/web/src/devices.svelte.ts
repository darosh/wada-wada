// Where the sound and the MIDI of the page go: the choice of an output device, and of the device
// of a MIDI node. What is chosen shows as cards (`DeviceMenus.svelte`) until it is done.

import type { Edit } from '@wada-wada/graph'
import { deviceNames, hasMidi } from './midi.ts'
import { recallInputs, recallOutputs, rememberInputs, rememberOutputs } from './preferences.ts'
import type { Session } from './session.svelte.ts'
import type { Workspace } from './workspace.svelte.ts'

/** The choices of a node, with its device: none for the default one. */
const chosen = (all: Record<string, string>, node: string, device: string) => {
  const { [node]: _, ...rest } = all
  return device ? { ...rest, [node]: device } : rest
}

export class Devices {
  /** The output devices to choose from for a destination, while the card is open. */
  outputs = $state.raw<{ node: string; devices: { id: string; label: string }[] }>()
  /** The device of a destination that waits for the user to accept what it costs. */
  confirming = $state.raw<{ node: string; label: string }>()
  /** The MIDI devices to choose from for a node, while the card is open. */
  midiDevices = $state.raw<{ node: string; names: string[]; chosen: string }>()

  /** The input devices to choose from for a node, while the card is open. */
  inputDevices = $state.raw<{ node: string; names: string[]; chosen: string }>()

  readonly #session: Session
  readonly #workspace: Workspace
  readonly #apply: (edit: Edit) => boolean

  constructor(session: Session, workspace: Workspace, apply: (edit: Edit) => boolean) {
    this.#session = session
    this.#workspace = workspace
    this.#apply = apply
    session.outputDevices = recallOutputs()
    session.inputDevices = recallInputs()
  }

  /** The node is an audio input, whose device is chosen apart from the output's. */
  isInput = (node: string) =>
    this.#session.graph.nodes.find((n) => n.id === node)?.type === 'MediaStreamAudioSourceNode'

  /** Closes the card that is open. */
  cancel = () => {
    if (this.confirming) this.confirming = undefined
    else if (this.midiDevices) this.midiDevices = undefined
    else if (this.inputDevices) this.inputDevices = undefined
    else this.outputs = undefined
  }

  /** Moves the sound of a destination to a device by its name, and keeps the choice for the next visit. */
  useOutput = async (node: string, label: string) => {
    const session = this.#session
    this.outputs = undefined
    this.confirming = undefined
    const next = chosen(session.outputDevices, node, label)
    // to or from having no device at all the sandbox must be made again: only one that has
    // the origin of the page can use a device
    const again =
      Object.values(session.outputDevices).some(Boolean) !== Object.values(next).some(Boolean)
    const why = again ? undefined : await session.setSink(node, label)
    if (why) {
      this.#workspace.refused = why
      return
    }
    session.outputDevices = next
    rememberOutputs(next)
    if (again && session.playing) void session.run(this.#workspace.code, true)
  }

  /** A device asks for a sandbox that shares the origin of the page: the user must agree. */
  chooseDevice = (node: string, label: string) => {
    if (label && !Object.values(this.#session.outputDevices).some(Boolean))
      this.confirming = { node, label }
    else void this.useOutput(node, label)
  }

  /**
   * Lets the user choose the output device of the sound. Chrome has no picker of its
   * own yet, so the names come from the list of devices, which needs the permission for
   * the microphone once: without it the browser gives no names.
   */
  async chooseOutput(node: string) {
    const workspace = this.#workspace
    workspace.refused = ''
    const media = navigator.mediaDevices as MediaDevices & {
      selectAudioOutput?: () => Promise<{ deviceId: string; label: string }>
    }
    try {
      if (media.selectAudioOutput) {
        return this.chooseDevice(node, (await media.selectAudioOutput()).label)
      }
      if (!media.enumerateDevices) throw new Error('page is not secure, no output can be chosen')
      let found = await media.enumerateDevices()
      if (found.some((d) => d.kind === 'audiooutput' && !d.label)) {
        const stream = await media.getUserMedia({ audio: true })
        for (const track of stream.getTracks()) track.stop()
        found = await media.enumerateDevices()
      }
      this.outputs = {
        node,
        devices: found
          .filter((d) => d.kind === 'audiooutput')
          .map((d) => ({ id: d.deviceId, label: d.label })),
      }
    } catch (error) {
      // closing the picker is no error
      if ((error as Error).name !== 'NotAllowedError') workspace.refused = (error as Error).message
      else if (!media.selectAudioOutput)
        workspace.refused = 'allow the microphone to list output devices'
    }
  }

  /**
   * Lets the user choose the device of an audio input. The code has the permission for the
   * microphone already, which is what gives the names.
   */
  async chooseInput(node: string) {
    const workspace = this.#workspace
    workspace.refused = ''
    try {
      const found = await navigator.mediaDevices.enumerateDevices()
      this.inputDevices = {
        node,
        names: found.filter((d) => d.kind === 'audioinput' && d.label).map((d) => d.label),
        chosen: this.#session.inputDevices[node] ?? '',
      }
    } catch (error) {
      workspace.refused = (error as Error).message
    }
  }

  /** Gives an audio input a device, `''` for the default one, keeps it, and runs the code again. */
  useInput = (node: string, device: string) => {
    const session = this.#session
    this.inputDevices = undefined
    session.inputDevices = chosen(session.inputDevices, node, device)
    rememberInputs(session.inputDevices)
    const code = this.#workspace.code
    if (session.playing) void session.run(code, true)
    else void session.warmup(code, true)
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
