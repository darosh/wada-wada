// What the view did for each frame of a recorded picture, and what it says of the take: whether
// the frames came evenly, and whether drawing them took longer than the room that they have.

/** One frame that the view drew. */
export interface FrameInfo {
  /** When the screen began the frame (the time of the animation frame), in ms of the page. */
  at: number
  /** Since the frame before that was drawn, in ms. */
  gap: number
  /** From the beginning of the frame to the end of its drawing, in ms: the cost of it. */
  work: number
  /** The time of the scene at the frame, in ms. */
  scene: number
}

export interface Diagnosis {
  frames: number
  /** From the first frame to the last, in s. */
  seconds: number
  /** Frames a second, on average. */
  fps: number
  /** The gaps between frames, in ms: the middle one, the slowest 5 %, the longest, and how much they vary. */
  gap: { median: number; p95: number; max: number; deviation: number }
  /** Frames that came more than half a gap late: the stutters. */
  late: number
  /** The cost of drawing, in ms: the middle one, the slowest 5 %, the longest. */
  work: { median: number; p95: number; max: number }
}

const at = (sorted: number[], share: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? 0

/** The numbers of a take for frames that should come every `target` ms. The first frame has no gap before it. */
export function diagnose(frames: readonly FrameInfo[], target: number): Diagnosis {
  const gaps = frames.slice(1).map((f) => f.gap)
  const sortedGaps = gaps.toSorted((a, b) => a - b)
  const works = frames.map((f) => f.work).toSorted((a, b) => a - b)
  const mean = gaps.reduce((sum, g) => sum + g, 0) / (gaps.length || 1)
  const variance = gaps.reduce((sum, g) => sum + (g - mean) ** 2, 0) / (gaps.length || 1)
  const seconds = frames.length > 1 ? (frames.at(-1)!.at - frames[0]!.at) / 1000 : 0
  return {
    frames: frames.length,
    seconds,
    fps: seconds ? (frames.length - 1) / seconds : 0,
    gap: {
      median: at(sortedGaps, 0.5),
      p95: at(sortedGaps, 0.95),
      max: sortedGaps.at(-1) ?? 0,
      deviation: Math.sqrt(variance),
    },
    late: gaps.filter((g) => g > target * 1.5).length,
    work: { median: at(works, 0.5), p95: at(works, 0.95), max: works.at(-1) ?? 0 },
  }
}
