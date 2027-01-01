// The keys that move the camera of the 3D view: a step along the floor, a turn, a tilt, a dolly.

/** What of the 3D view these keys need. */
interface Camera {
  shiftFloor(by: number): void
  stepTilt(by: 1 | -1): void
  turn(by: 1 | -1): void
  dolly(by: 1 | -1): void
  pan(right: -1 | 0 | 1, up: -1 | 0 | 1): void
}

/** The keys that move the selection or the camera in the 3D view. */
export function cameraKeys(view: () => Camera | undefined) {
  /** A step of the camera along the screen or the floor; with Cmd the browser would go back or forward. */
  const pan = (event: KeyboardEvent, right: -1 | 0 | 1, up: -1 | 0 | 1) => {
    event.preventDefault()
    view()?.pan(right, up)
  }
  return {
    floorUp: () => view()?.shiftFloor(1),
    floorDown: () => view()?.shiftFloor(-1),
    tiltUp: () => view()?.stepTilt(1),
    tiltDown: () => view()?.stepTilt(-1),
    turnLeft: () => view()?.turn(-1),
    turnRight: () => view()?.turn(1),
    dollyIn: () => view()?.dolly(1),
    dollyOut: () => view()?.dolly(-1),
    panLeft: (event: KeyboardEvent) => pan(event, -1, 0),
    panRight: (event: KeyboardEvent) => pan(event, 1, 0),
    panAway: (event: KeyboardEvent) => pan(event, 0, 1),
    panToward: (event: KeyboardEvent) => pan(event, 0, -1),
  }
}
