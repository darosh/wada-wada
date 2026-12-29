// The options and the ffmpeg arguments of `vp run banner`: the parts of the driver without a browser.
import { expect, test } from 'vite-plus/test'
import {
  colorsFor,
  gifArgs,
  parseOptions,
  scaleArgs,
  shotFile,
  webpArgs,
} from '../../scripts/banner-lib.ts'

test('the defaults are the banner of the project', () => {
  expect(parseOptions([])).toEqual({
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
  })
})

test('each flag is read, and the last of a flag wins', () => {
  const o = parseOptions([
    '--size',
    '800x600',
    '--scale',
    '0.25',
    '--frame',
    '200',
    '--compression',
    '10',
    '--compression',
    '80',
    '--format',
    'webp',
    '--format',
    'gif',
    '--out',
    '/tmp/x',
    '--scenario',
    'a.wada',
    '--shots',
    '3',
    '--headed',
    '--url',
    'http://localhost:1/',
  ])
  expect(o).toEqual({
    size: { width: 800, height: 600 },
    scale: 0.25,
    frame: 200,
    compression: 80,
    format: 'gif',
    out: '/tmp/x',
    scenario: 'a.wada',
    shots: 3,
    headed: true,
    url: 'http://localhost:1/',
  })
})

test.each([
  [['--scale', '0'], 'scale'],
  [['--scale', '2'], 'scale'],
  [['--compression', '101'], 'compression'],
  [['--compression', '-1'], 'compression'],
  [['--size', '800'], 'size'],
  [['--frame', '5'], 'frame'],
  [['--format', 'jpg'], 'format'],
  [['--format', 'gif,webp'], 'format'],
  [['--format'], 'format'],
  [['--nonsense'], '--nonsense'],
  // the frames are always kept, in the folder of the driver
  [['--keep-frames'], '--keep-frames'],
  [['--scale'], 'scale'],
])('bad input %j says which flag', (argv, word) => {
  expect(() => parseOptions(argv)).toThrow(word)
})

test('the palette shrinks from 256 colors to 32 as the compression goes up', () => {
  expect([0, 50, 100].map(colorsFor)).toEqual([256, 144, 32])
})

test('a shot is saved as its number and its name in the scenario', () => {
  expect(shotFile(1, 'synth-flat')).toBe('01_synth-flat.png')
  expect(shotFile(12, 'cs80-close')).toBe('12_cs80-close.png')
  expect(shotFile(3, 'a b/c:d')).toBe('03_a_b_c_d.png')
  expect(shotFile(4, '')).toBe('04_shot.png')
})

test('the frames are scaled by ffmpeg, in the order of their numbers, into a folder of their own', () => {
  const args = scaleArgs('/t/frames', parseOptions([]), '/t/small/%02d.png')
  expect(args.join(' ')).toContain('-pattern_type glob -i /t/frames/*.png')
  expect(args.join(' ')).toContain('scale=iw*0.5:-2')
  expect(args.at(-1)).toBe('/t/small/%02d.png')
})

test('webp is made by img2webp: the frame time, the quality from the compression, the frames in order', () => {
  const frames = ['/t/01.png', '/t/02.png']
  const args = webpArgs(frames, parseOptions([]))
  expect(args.join(' ')).toContain('-loop 0')
  expect(args.join(' ')).toContain('-d 350')
  expect(args.join(' ')).toContain('-lossy')
  expect(args.join(' ')).toContain('-q 50')
  expect(args.slice(args.indexOf('/t/01.png'), args.indexOf('/t/01.png') + 2)).toEqual(frames)
  expect(args.slice(-2)).toEqual(['-o', './assets/banner.webp'])
  expect(webpArgs(frames, parseOptions(['--compression', '80'])).join(' ')).toContain('-q 20')
})

test('gif: a palette pass and an encode pass, the dither follows the compression', () => {
  const { palette, encode } = gifArgs('/t/%02d.png', parseOptions([]), '/t/palette.png')
  expect(palette.join(' ')).toContain('palettegen=max_colors=144')
  expect(palette.at(-1)).toBe('/t/palette.png')
  expect(encode.join(' ')).toContain('paletteuse=dither=sierra2_4a')
  expect(encode).toContain('/t/palette.png')
  expect(encode.join(' ')).toContain('-framerate 1000/350')
  expect(encode.at(-1)).toBe('./assets/banner.gif')
  const heavy = gifArgs('x', parseOptions(['--compression', '95']), 'p.png')
  expect(heavy.encode.join(' ')).toContain('dither=none')
  expect(gifArgs('x', parseOptions(['--compression', '75']), 'p').encode.join(' ')).toContain(
    'dither=bayer:bayer_scale=3',
  )
})

test('png keeps the shots only', () => {
  expect(parseOptions(['--format', 'png']).format).toBe('png')
})
