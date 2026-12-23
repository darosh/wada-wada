// How far the waves of oscillators have drifted, which is the same for all of them.

/** Cycles a second that a wave drifts by, while playing. */
const DRIFT = 0.5

/** How far into a cycle the wave has drifted, `time` seconds into playing: 0 up to 1. */
export const driftPhase = (time: number) => {
  const x = time * DRIFT
  return x - Math.floor(x)
}
