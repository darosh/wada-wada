// The range that a Parameter slider takes from the parameter that it is connected to.
import { scaleOf } from '@wada-wada/ui-3d'

/** A range that is wider than this, to either side, says nothing of what to drag over. */
const WIDE = 1000

/** The ranges that the Web Audio spec gives params, by name, when the patch is not running to say. */
const SPEC: Record<string, [number, number]> = {
  pan: [-1, 1],
  threshold: [-100, 0],
  knee: [0, 40],
  ratio: [1, 20],
  attack: [0, 1],
  release: [0, 1],
  delayTime: [0, 1],
}

/** What the range of a param is, from the patch that runs it, or else from its name. */
export function rangeOfParam(
  name: string,
  live: { value: number; min?: number; max?: number } | undefined,
): [number, number] | undefined {
  return live ? sliderRangeFor(live) : SPEC[name]
}

/** The range of the parameter when it is small (pan: -1 to 1), else 0 to the top of the gain scale. */
export function sliderRangeFor({
  value,
  min = -Infinity,
  max = Infinity,
}: {
  value: number
  min?: number
  max?: number
}): [number, number] {
  if (Math.abs(min) <= WIDE && Math.abs(max) <= WIDE) return [min, max]
  const top = scaleOf(value)
  return value < 0 ? [-top, top] : [0, top]
}
