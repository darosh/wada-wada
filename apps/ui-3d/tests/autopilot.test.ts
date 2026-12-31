import type { NodeLive } from '@wada-wada/graph'
import { describe, expect, it } from 'vite-plus/test'
import { Autopilot, type Place } from '../src/autopilot.ts'
import { seeded } from '../src/autopilot-math.ts'
import { dollyFor, lensFor } from '../src/camera-math.ts'
import { AUTOPILOT, CAMERA, GRID } from '../src/config.ts'
import type { Pose, Shot } from '../src/shots.ts'

const start: Pose = { x: 3, y: -2, z: 0, reach: 30, tilt: 10, yaw: 0 }
const frame: Pose = { x: 10, y: 0, z: 0, reach: 40, tilt: 0, yaw: 0 }
const place = (id: string, x: number, y: number): Place => ({
  id,
  x,
  y,
  z: 0,
  floor: 0,
  generator: id === 'osc',
  constant: false,
})
const places = [
  place('osc', 0, 0),
  place('filter', 8, 2),
  place('gain', 16, -3),
  place('out', 24, 0),
]
const heard = (peak: number): NodeLive => ({
  created: 1,
  started: 0,
  ended: 0,
  params: {},
  settings: {},
  signal: { peak, value: 0 },
})
const sounding = { osc: heard(1), filter: heard(0.6), gain: heard(0.4), out: heard(0.3) }

function make(over: { spots?: () => Place[]; frame?: () => Pose } = {}) {
  return new Autopilot({
    frame: over.frame ?? (() => frame),
    spots: over.spots ?? (() => places),
    random: seeded(AUTOPILOT.seed),
  })
}

/** Runs frames of 16 ms; every pose that came, with the one it was before. */
function run(pilot: Autopilot, ms: number, live: Record<string, NodeLive> = sounding) {
  const poses: Pose[] = []
  for (let t = 0; t < ms; t += 16) {
    const pose = pilot.tick(16, live)
    if (pose) poses.push(pose)
  }
  return poses
}

const away = (a: Pose, b: Pose) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.reach - b.reach, a.tilt - b.tilt)

describe('Autopilot', () => {
  it('does not jump out on the start when the camera is nearer than the least cells allow', () => {
    // a small graph is framed close: its start is nearer than the clamp, which must not pop it out
    const near: Pose = { x: 12, y: 0, z: 0, reach: CAMERA.minFrame, tilt: 0, yaw: 0 }
    const pilot = make({ spots: () => places.slice(0, 3), frame: () => near })
    pilot.start(near)
    const poses = run(pilot, 400)
    for (const pose of poses) expect(pose.reach).toBeLessThan(near.reach * 1.01)
    // and the way back does not step either
    pilot.stop()
    const [before, after] = [poses.at(-1)!, run(pilot, 16)[0]!]
    expect(Math.abs(after.reach - before.reach) / before.reach).toBeLessThan(0.01)
  })

  it('never has fewer than the least cells on screen, also while a move overshoots', () => {
    const pitch = GRID.cell * Math.sqrt(3)
    for (const seed of [1, 2, 4]) {
      const pilot = new Autopilot({ frame: () => frame, spots: () => places, random: seeded(seed) })
      pilot.start(start)
      for (const pose of run(pilot, 240_000)) {
        const lens = lensFor(pose.tilt, {
          flat: CAMERA.topFov,
          full: CAMERA.fov,
          until: CAMERA.fovUntil,
          curve: CAMERA.fovCurve,
        })
        const cells =
          (2 * pose.reach * dollyFor(lens, CAMERA.fov) * Math.tan((lens * Math.PI) / 360)) / pitch
        // the limit is taken up by a short ramp: a camera may be 2% nearer while it does
        expect(cells).toBeGreaterThanOrEqual(AUTOPILOT.minCells * 0.97)
      }
    }
  })

  it('flies a far shot no faster than a near one: its speed is held to the pace of the config', () => {
    const far = Array.from({ length: 4 }, (_, i) => place(i ? `n${i}` : 'osc', i * 400, 0))
    const pilot = make({ spots: () => far })
    pilot.start(start)
    const poses = run(pilot, 20_000)
    const fastest = Math.max(
      ...poses.slice(1).map((p, i) => {
        const before = poses[i]!
        const moved = Math.hypot(p.x - before.x, p.y - before.y, p.reach - before.reach)
        return ((moved / 16) * 1000) / Math.max(before.reach, 1)
      }),
    )
    expect(fastest).toBeLessThan(AUTOPILOT.move.pace.where * 1.2)
  })

  it('turns no faster than the pace of the config', () => {
    const pilot = make()
    pilot.start(start)
    const poses = run(pilot, 30_000)
    const fastest = Math.max(
      ...poses.slice(1).map((p, i) => {
        const b = poses[i]!
        return (Math.hypot(p.tilt - b.tilt, ((p.yaw - b.yaw + 540) % 360) - 180) / 16) * 1000
      }),
    )
    expect(fastest).toBeLessThan(AUTOPILOT.move.pace.turn)
  })

  it('does nothing until it is started', () => {
    const pilot = make()
    expect(pilot.state).toBe('off')
    expect(pilot.tick(16, sounding)).toBeUndefined()
  })

  it('films: the camera goes somewhere, and then somewhere else', () => {
    const pilot = make()
    pilot.start(start)
    expect(pilot.state).toBe('filming')
    const poses = run(pilot, 30_000)
    expect(poses.length).toBeGreaterThan(1000)
    expect(away(poses[0]!, start)).toBeLessThan(1)
    expect(Math.max(...poses.map((p) => away(p, start)))).toBeGreaterThan(5)
    // it keeps moving on: not one pose for the last 10 seconds
    const late = poses.slice(-600)
    expect(Math.max(...late.map((p) => away(p, late[0]!)))).toBeGreaterThan(1)
  })

  it('films something calm with no values at all, and with no nodes', () => {
    for (const spots of [() => places, () => []]) {
      const pilot = make({ spots })
      pilot.start(start)
      const poses = run(pilot, 20_000, {})
      expect(poses.length).toBeGreaterThan(1000)
      for (const p of poses) {
        expect(Object.values(p).every(Number.isFinite)).toBe(true)
        expect(p.reach).toBeGreaterThanOrEqual(CAMERA.minDistance)
      }
      expect(pilot.state).toBe('filming')
    }
  })

  it('comes back to where it was, from the middle of a shot, and is off', () => {
    const pilot = make()
    pilot.start(start)
    run(pilot, 9000)
    pilot.stop()
    expect(pilot.state).toBe('returning')
    const poses = run(pilot, AUTOPILOT.back * 2)
    expect(pilot.state).toBe('off')
    expect(away(poses.at(-1)!, start)).toBeLessThan(0.05)
    expect(pilot.tick(16, sounding)).toBeUndefined()
  })

  it('stops twice, and starts again on the way back, without a jump', () => {
    const pilot = make()
    pilot.start(start)
    const before = run(pilot, 7000).at(-1)!
    pilot.stop()
    pilot.stop()
    const back = run(pilot, 400)
    expect(away(before, back[0]!)).toBeLessThan(1)
    pilot.start({ ...start, x: 99 })
    expect(pilot.state).toBe('filming')
    const after = run(pilot, 16)[0]!
    expect(away(back.at(-1)!, after)).toBeLessThan(1)
    // and the way back is still to where it was first
    pilot.stop()
    const home = run(pilot, AUTOPILOT.back * 3)
    expect(away(home.at(-1)!, start)).toBeLessThan(0.05)
  })

  it('leaves a shot at once when the node that it looks at is gone', () => {
    let nodes = places
    const pilot = make({ spots: () => nodes })
    pilot.start(start)
    // until a shot has a node to look at
    for (let i = 0; i < 20_000 && !pilot.shot?.focus; i++) pilot.tick(16, sounding)
    const focus = pilot.shot?.focus
    expect(focus).toBeDefined()
    nodes = places.filter((p) => p.id !== focus)
    const poses = run(pilot, 16 * 3)
    expect(pilot.shot?.focus).not.toBe(focus)
    // no jump either: a spring goes on from where it is
    for (const [i, p] of poses.entries()) if (i) expect(away(p, poses[i - 1]!)).toBeLessThan(1)
  })

  it('does not come to a stop between shots: the next one starts while the camera still moves', () => {
    const pilot = make()
    pilot.start(start)
    let last: Pose | undefined
    let before: Shot | undefined
    const speeds: number[] = []
    for (let i = 0; i < 180_000 / 16; i++) {
      const pose = pilot.tick(16, sounding)!
      if (before && pilot.shot !== before && last) speeds.push(away(pose, last) / 16)
      before = pilot.shot
      last = pose
    }
    expect(speeds.length).toBeGreaterThan(5)
    // units a millisecond: at rest it is nothing, and 0.0001 is a tenth of a unit a second
    expect(Math.min(...speeds)).toBeGreaterThan(0.0001)
  })

  it('starts each move gently: what the camera speeds up by does not jump', () => {
    const pilot = make()
    pilot.start(start)
    const poses = run(pilot, 90_000)
    for (const key of ['x', 'y', 'reach', 'tilt'] as const) {
      const acc = poses.slice(2).map((p, i) => p[key] - 2 * poses[i + 1]![key] + poses[i]![key])
      const jump = Math.max(...acc.slice(1).map((a, i) => Math.abs(a - acc[i]!)))
      const most = Math.max(...acc.map(Math.abs))
      // one frame: the speeding up changes by a small part of what it comes to
      expect(jump / most).toBeLessThan(0.15)
    }
  })

  it('can be stopped on the spot', () => {
    const pilot = make()
    pilot.start(start)
    run(pilot, 1000)
    // it says where the camera was before
    expect(pilot.halt()).toEqual(start)
    expect(pilot.state).toBe('off')
    expect(pilot.tick(16, sounding)).toBeUndefined()
    expect(pilot.halt()).toBeUndefined()
  })

  it('turns the short way round', () => {
    const pilot = make({ frame: () => ({ ...frame, yaw: 10 }) })
    pilot.start({ ...start, yaw: 350 })
    for (const p of run(pilot, 8000, {})) expect(p.yaw).toBeGreaterThan(300)
  })
})

describe('selecting what it films', () => {
  it('keeps a node for the least time before the next', () => {
    const pilot = make()
    pilot.start(start)
    const seen: { at: number; id: string | undefined }[] = []
    let t = 0
    for (; t < 60_000; t += 16) {
      pilot.tick(16, sounding)
      if (pilot.watching !== seen.at(-1)?.id) seen.push({ at: t, id: pilot.watching })
    }
    expect(seen.length).toBeGreaterThan(1)
    for (let i = 2; i < seen.length; i++)
      expect(seen[i]!.at - seen[i - 1]!.at).toBeGreaterThanOrEqual(AUTOPILOT.selectHold - 16)
  })

  it('has the destination on the first tick, or else a node', () => {
    const out = places.map((p) => (p.id === 'out' ? { ...p, destination: true } : p))
    const pilot = make({ spots: () => out })
    pilot.start(start)
    pilot.tick(16, sounding)
    expect(pilot.watching).toBe('out')
    const other = make()
    other.start(start)
    other.tick(16, sounding)
    expect(other.watching).toBeDefined()
  })

  it('chooses a node of the type of the one before less', () => {
    const typed = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => ({
      ...place(id, i * 3, (i % 2) * 2),
      generator: false,
      type: i % 2 ? 'GainNode' : 'BiquadFilterNode',
    }))
    const live = Object.fromEntries(typed.map((p) => [p.id, heard(1)]))
    const same = (factor: number) => {
      const was = AUTOPILOT.sameType
      ;(AUTOPILOT as { sameType: number }).sameType = factor
      try {
        const pilot = make({ spots: () => typed })
        pilot.start(start)
        const seen: string[] = []
        for (let t = 0; t < 600_000; t += 16) {
          pilot.tick(16, live)
          if (pilot.watching && pilot.watching !== seen.at(-1)) seen.push(pilot.watching)
        }
        const type = (id: string) => typed.find((p) => p.id === id)!.type
        return seen.filter((id, i) => i > 0 && type(id) === type(seen[i - 1]!)).length / seen.length
      } finally {
        ;(AUTOPILOT as { sameType: number }).sameType = was
      }
    }
    expect(same(4)).toBeLessThan(same(1))
  })

  it('keeps the first node for the first hold', () => {
    const pilot = make()
    pilot.start(start)
    pilot.tick(16, sounding)
    const first = pilot.watching
    let t = 16
    for (; t < AUTOPILOT.firstHold - 100; t += 16) pilot.tick(16, sounding)
    expect(pilot.watching).toBe(first)
  })

  it('is none when it is off', () => {
    const pilot = make()
    pilot.start(start)
    run(pilot, 1000)
    expect(pilot.watching).toBeDefined()
    pilot.halt()
    expect(pilot.watching).toBeUndefined()
  })
})
