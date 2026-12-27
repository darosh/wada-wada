// The camera that films by itself while a patch plays: when it starts, what takes it over, how it centres.
import type { NodeLive } from '@wada-wada/graph'
import { AUTOPILOT, CAMERA } from './config.ts'
import { lookedAtFor } from './camera-math.ts'
import { stepSpring } from './autopilot-math.ts'
import { Autopilot } from './autopilot.ts'
import type { Pose } from './shots.ts'
import type { ViewState } from './hud-text.ts'
import type { ViewScene } from './view-scene.ts'

/** What the film needs of the view that it moves the camera of. */
export interface FilmView {
  canvas: HTMLCanvasElement
  screen: () => { width: number; height: number }
  state: () => ViewState | undefined
  seen: () => ViewScene
  /** The floors that are not seen. */
  hidden: ReadonlySet<number>
  /** The middle of all nodes, and how far away the camera shows them all in a picture of this aspect. */
  framing: (aspect: number) => { x: number; y: number; distance: number }
  /** Where the camera is, or nothing while it has not been made. */
  pose: () => Pose | undefined
  putAt: (pose: Pose) => void
  /** Selects the node alone, or none. */
  select: (id: string | undefined) => void
}

export function createFilm(host: FilmView) {
  const { canvas, screen, state, seen, hidden, framing } = host
  /** What the nodes do now, which the autopilot goes by. */
  let live: Record<string, NodeLive> = {}
  /** When the user last did something to the camera, in ms. The autopilot waits for `AUTOPILOT.resume` after it. */
  let lastInput = -Infinity
  /** How far, in pixels, the picture is moved to the right, off the editor. It glides. */
  const centring = { value: 0, speed: 0 }

  /** How much of the width of the view is not under the editor, over its height. */
  const visibleAspect = () =>
    Math.max(0.1, (screen().width - (state()?.inset ?? 0)) / (screen().height || 1))

  const pilot = new Autopilot({
    aspect: visibleAspect,
    frame: () => {
      const { x, y, distance } = framing(visibleAspect())
      const heights = [...seen().centers.keys()].map((id) => seen().zOf(seen().floorOf(id)))
      const z = heights.length ? heights.reduce((sum, h) => sum + h, 0) / heights.length : 0
      return { x, y, z, reach: distance, tilt: 0, yaw: 0 }
    },
    spots: () => {
      const nodes = new Map((state()?.graph.nodes ?? []).map((n) => [n.id, n]))
      return [...seen().centers].flatMap(([id, c]) => {
        const floor = seen().floorOf(id)
        if (hidden.has(floor)) return []
        const n = nodes.get(id)
        const generator = !!n && n.inputs === 0 && (n.outputs ?? 0) > 0
        const constant = n?.type === 'ConstantSourceNode'
        const destination = n?.type === 'AudioDestinationNode'
        return [
          {
            id,
            x: c.x,
            y: c.y,
            z: seen().zOf(floor),
            floor,
            generator,
            constant,
            destination,
            type: n?.type,
          },
        ]
      })
    },
  })

  /** The node that the autopilot selected. */
  let mine: string | undefined
  /** A play has started, and the autopilot has not selected yet: what is selected then is let go. */
  let claim = false
  /** Whether the autopilot was asked to film at the last tick. */
  let asked = false
  /** The user has the camera: what is selected stays, until the autopilot films again. */
  let took = false
  function selecting() {
    const filming = pilot.state === 'filming'
    if (filming) took = false
    if (took) return
    const want = filming && state()?.autopilotSelects ? pilot.watching : undefined
    if (want === mine && !(claim && want)) return
    // a selection that the user made is theirs
    const chosen = state()?.selected ?? []
    // a play that starts takes the selection once: the caret of the editor selects too, and that is not a choice
    const ours = claim || chosen.length === 0 || (chosen.length === 1 && chosen[0] === mine)
    if (want) claim = false
    if (ours) host.select(want)
    mine = ours ? want : undefined
  }

  const touched = () => (lastInput = performance.now())
  // a press is not steering yet, and may be a click on a node: the camera goes home, which is where the user left it
  canvas.addEventListener(
    'pointerdown',
    () => {
      pilot.stop()
      took = true
      touched()
    },
    { capture: true },
  )
  canvas.addEventListener('pointerup', touched)
  canvas.addEventListener('pointermove', (event) => {
    if (event.buttons) touched()
  })

  /** The autopilot films while a patch plays, when it is asked for: it waits for the user to be still, and goes back when the play ends. */
  function filmWhilePlaying() {
    const at = host.pose()
    if (!at) return
    const wanted = (state()?.autopilot ?? false) && (state()?.playing ?? false)
    if (wanted && !asked) claim = true
    asked = wanted
    if (!wanted) {
      claim = false
      return pilot.stop()
    }
    if (pilot.state === 'filming' || performance.now() - lastInput < AUTOPILOT.resume) return
    if (!seen().centers.size) return
    pilot.start(at)
  }

  return {
    /** The user steers: the camera is theirs, where it is. */
    adopt() {
      pilot.halt()
      took = true
      touched()
    },
    /** Ends the autopilot where the camera is, and puts it back where it was: tilt, turn and all. */
    end(byUser = true) {
      took = true
      const before = pilot.halt()
      if (before) host.putAt(before)
      if (byUser) touched()
    },
    live(nodes: Record<string, NodeLive>) {
      live = nodes
    },
    /** Whether the picture has to be drawn, as the camera moves. */
    busy: () => pilot.state !== 'off',
    filming: () => pilot.state === 'filming',
    /** Moves the camera as the autopilot says, `ms` on. */
    tick(ms: number) {
      filmWhilePlaying()
      const flown = pilot.tick(ms, live)
      selecting()
      if (!flown || !host.pose()) {
        centring.value = centring.speed = 0
        return
      }
      // while it films, the middle of the part that is not under the editor is the middle of the picture
      const filming = pilot.state === 'filming'
      if (pilot.state === 'off') centring.value = centring.speed = 0
      else {
        // on the way home it goes as the camera does, so that it is none at the end
        const omega = filming ? AUTOPILOT.omega.centre : 10_000 / AUTOPILOT.back
        stepSpring(centring, filming ? (state()?.inset ?? 0) / 2 : 0, omega, ms)
      }
      const at = lookedAtFor(
        flown,
        flown.yaw,
        flown.reach,
        centring.value,
        screen().height,
        CAMERA.fov,
      )
      host.putAt({ ...flown, x: at.x, y: at.y })
    },
  }
}

export type Film = ReturnType<typeof createFilm>
