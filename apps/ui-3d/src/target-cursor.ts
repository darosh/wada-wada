// What a press on a target of the 3D view would do, as the cursor says it.

import type { CursorName } from './cursor.ts'
import type { Scene } from './scene.ts'
import type { Target } from './target.ts'

/** What a press there would do, with the left button. */
export function cursorFor(
  target: Target,
  playing: boolean | undefined,
  scene: Pick<Scene, 'faceOf'>,
  selected?: string,
): CursorName {
  if (!target) return 'idle'
  if ('link' in target) return 'select'
  if ('node' in target && target.zone === 'key') return playing ? 'play' : 'move'
  if ('legend' in target) {
    const face = selected === undefined ? undefined : scene.faceOf(selected)
    if (target.legend.startsWith('port:')) return 'idle'
    if (!face || face.kind.info) return 'idle'
    if (face.off.has(target.legend)) return 'disabled'
    // a choice is turned, as the type of an oscillator is, and a number is dragged
    return face.kind.cursor(target.legend, face.off) === 'turn' ? 'turn' : 'upDown'
  }
  // the button of a clip or a transport has nothing to start while the code does not run
  if (target.zone === 'button' && !playing) return 'disabled'
  const face = target.zone === undefined ? undefined : scene.faceOf(target.node)
  if (!face) return 'move'
  return face.kind.cursor(target.zone!, face.off) ?? 'disabled'
}
