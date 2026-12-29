// The options and the ffmpeg arguments of `vp run banner`: what the driver does without a browser.

export interface Options {
  size: { width: number; height: number }
  /** The size of the output, as a part of the window. */
  scale: number
  /** How long each frame is shown, in ms. */
  frame: number
  /** 0 to 100: higher is smaller and rougher. */
  compression: number
  /** One format for a run: the file is `out` and this extension. */
  format: 'gif' | 'webp' | 'png'
  /** The path of the outputs, without `.gif` and `.webp`. */
  out: string
  scenario: string
  /** How many shots the scenario must take, when known. */
  shots: number | undefined
  headed: boolean
  /** An app that already runs: the driver starts none. */
  url: string | undefined
}

const number = (flag: string, value: string | undefined) => {
  const n = Number(value)
  if (value === undefined || value === '' || !Number.isFinite(n))
    throw new Error(`${flag} takes a number`)
  return n
}

const within = (flag: string, n: number, low: number, high: number, what: string) => {
  if (!(n >= low && n <= high)) throw new Error(`${flag} (${what}) is from ${low} to ${high}`)
  return n
}

/** What each flag does to the options: it reads its value with `next`. */
const FLAGS: Record<string, (o: Options, next: () => string | undefined) => void> = {
  '--headed': (o) => void (o.headed = true),
  '--size': (o, next) => {
    const [, w, h] = /^(\d+)x(\d+)$/.exec(next() ?? '') ?? []
    if (!w) throw new Error('--size takes WIDTHxHEIGHT, such as 1600x1200')
    o.size = { width: Number(w), height: Number(h) }
  },
  '--scale': (o, next) => {
    o.scale = number('--scale', next())
    if (!(o.scale > 0 && o.scale <= 1)) throw new Error('--scale (the scale) is above 0, up to 1')
  },
  '--frame': (o, next) => {
    o.frame = number('--frame', next())
    if (o.frame < 20) throw new Error('--frame (the frame time) is at least 20 ms')
  },
  '--compression': (o, next) => {
    o.compression = within(
      '--compression',
      number('--compression', next()),
      0,
      100,
      'the compression',
    )
  },
  '--format': (o, next) => {
    const format = next()
    if (format !== 'gif' && format !== 'webp' && format !== 'png')
      throw new Error(
        '--format (the format) is gif, webp or png (the shots as they are, no file made)',
      )
    o.format = format
  },
  '--shots': (o, next) => void (o.shots = number('--shots', next())),
  '--out': (o, next) => void (o.out = next() ?? ''),
  '--scenario': (o, next) => void (o.scenario = next() ?? ''),
  '--url': (o, next) => void (o.url = next()),
}

/** The options from the flags, after the defaults of the banner; the last of a flag wins. */
export function parseOptions(argv: string[]): Options {
  const o: Options = {
    size: { width: 1600, height: 1200 },
    scale: 0.5,
    frame: 350,
    compression: 50,
    format: 'webp',
    out: './assets/banner',
    scenario: 'apps/web/scripts/banner.wada',
    shots: undefined,
    headed: false,
    url: undefined,
  }
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]!
    const handler = FLAGS[flag]
    if (!handler) throw new Error(`unknown flag ${flag}`)
    handler(o, () => argv[++i])
  }
  return o
}

/** The size of the palette of a GIF: 256 colors with no compression, 32 with all. */
export const colorsFor = (compression: number) => Math.round(256 - (compression * 224) / 100)

const rate = (o: Options) => ['-framerate', `1000/${o.frame}`]

/** The file of a shot: its number, so that they sort in the order of the scenario, and its name there. */
export const shotFile = (n: number, name: string) =>
  `${String(n).padStart(2, '0')}_${name.replace(/[^\w.-]+/g, '_') || 'shot'}.png`

/** ffmpeg arguments that scale the PNG files of the folder `frames`, by their names, into `scaled` (a pattern). */
export const scaleArgs = (frames: string, o: Options, scaled: string): string[] => [
  '-y',
  '-pattern_type',
  'glob',
  '-i',
  `${frames}/*.png`,
  '-vf',
  `scale=iw*${o.scale}:-2`,
  scaled,
]

/**
 * Arguments of `img2webp`, for the animated WebP (the ffmpeg of a machine often has no WebP
 * encoder). `frames` are the PNG files, in order.
 */
export const webpArgs = (frames: string[], o: Options): string[] => [
  '-loop',
  '0',
  '-d',
  String(o.frame),
  '-lossy',
  '-q',
  String(100 - o.compression),
  '-m',
  '6',
  ...frames,
  '-o',
  `${o.out}.webp`,
]

/** The dither of the GIF: smooth while the file may be big, none when it must be small. */
const ditherFor = (compression: number) =>
  compression >= 90 ? 'none' : compression >= 70 ? 'bayer:bayer_scale=3' : 'sierra2_4a'

/** ffmpeg arguments for the GIF from the scaled frames: one pass makes the palette, the next uses it. */
export function gifArgs(frames: string, o: Options, palette: string) {
  return {
    palette: [
      '-y',
      ...rate(o),
      '-i',
      frames,
      '-vf',
      `palettegen=max_colors=${colorsFor(o.compression)}:stats_mode=diff`,
      palette,
    ],
    encode: [
      '-y',
      ...rate(o),
      '-i',
      frames,
      '-i',
      palette,
      '-lavfi',
      `paletteuse=dither=${ditherFor(o.compression)}`,
      '-loop',
      '0',
      `${o.out}.gif`,
    ],
  }
}
