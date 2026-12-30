// The flight that the camera is on, if any: the poses that it was asked to go through, and how far it is.
import { Flight } from './flight.ts'
import type { Pose } from './shots.ts'

export function createFlightRun(
  poseNow: () => Pose | undefined,
  putAt: (pose: Pose) => void,
  /** The autopilot is held off, so that it does not take over in the middle. */
  hold: () => void,
) {
  /** The path through the poses, and how long it has gone. */
  let flight: { path: Flight; age: number } | undefined
  return {
    get active() {
      return flight !== undefined
    },
    /** Goes on with the flight, `ms` of the scene on. */
    tick(ms: number) {
      if (!flight) return
      hold()
      flight.age += ms
      putAt(flight.path.at(flight.age))
      if (flight.age >= flight.path.ms) flight = undefined
    },
    /** Ends it, where the camera is. */
    cancel() {
      flight = undefined
    },
    flyTo: (pose: Pose, ms: number) => {
      const from = poseNow()
      if (!from) return
      const rest = { x: 0, y: 0, z: 0, reach: 0, tilt: 0, yaw: 0 }
      if (!flight) {
        flight = { path: new Flight(from, rest, rest, [{ pose, ms }]), age: 0 }
        return
      }
      // one more pose on the way: the path goes on from where the camera is, as it moves, through the
      // poses that are left, and then to this one
      const { path, age } = flight
      const { speed, push } = path.rates(age)
      let end = 0
      const left = path.stops.flatMap((stop) => {
        end += stop.ms
        return end > age ? [{ pose: stop.pose, ms: Math.min(stop.ms, end - age) }] : []
      })
      flight = { path: new Flight(path.at(age), speed, push, [...left, { pose, ms }]), age: 0 }
    },
  }
}
