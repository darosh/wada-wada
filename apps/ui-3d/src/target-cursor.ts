// What a press on a target of the 3D view would do, as the cursor says it.

import type { CursorName } from './cursor.ts'
import type { NodeKind } from './nodes/kind.ts'
import type { Scene } from './scene.ts'
import type { Target } from './target.ts'

/** Whether a drag on the name of a value in the legend changes it, up or down. */
function draggable(kind: NodeKind, param: string, values: object) {
  const before = JSON.stringify(values)
  // a choice moves by whole steps of a drag: the pixels of one step are well over
  return [40, -40, 400, -400].some((by) => JSON.stringify(kind.step(param, values, by)) !== before)
}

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
    // what a drag changes is dragged; what only a click does says what the click does
    // a choice is turned by a click, as the type of an oscillator is, even where a drag steps it too
    const says = face.kind.cursor(target.legend, face.off)
    if (says === 'turn') return 'turn'
    return draggable(face.kind, target.legend, face.values) ? 'upDown' : 'idle'
  }
  // the button of a clip or a transport has nothing to start while the code does not run
  if (target.zone === 'button' && !playing) return 'disabled'
  const face = target.zone === undefined ? undefined : scene.faceOf(target.node)
  if (!face) return 'move'
  return face.kind.cursor(target.zone!, face.off) ?? 'disabled'
}

/** Lights up what is under the pointer. What cannot be changed stays dark. */
export function lightFor(
  target: Target,
  cursor: CursorName,
  hud: { hover(param?: string): void },
  scene: Pick<Scene, 'hover' | 'faceOf'>,
) {
  const usable = target && !['idle', 'disabled'].includes(cursor)
  hud.hover(usable && 'legend' in target ? target.legend : undefined)
  if (!target || 'legend' in target) return scene.hover({})
  if ('link' in target) return scene.hover({ link: target.link })
  const face = target.zone === undefined ? undefined : scene.faceOf(target.node)
  const zone =
    face && face.kind.cursor(target.zone!, face.off) && cursor !== 'disabled'
      ? target.zone
      : undefined
  scene.hover({ node: target.node, zone })
}
