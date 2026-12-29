// Makes the overview picture of the app: `vp run overview`.
//
// The scenario overview.wada is played by banner.ts (the same driver, `--format png` keeps the shot
// only), and the annotations of overview.svg are laid over the shot. The shot is kept in
// overview-work/ (not in git), the picture is assets/overview.png. Needs rsvg-convert and magick.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const scripts = fileURLToPath(new URL('.', import.meta.url))
const work = path.join(scripts, 'overview-work')
const frames = path.join(scripts, 'banner-work', 'frames')
const out = path.join(root, 'assets', 'overview.png')
const SIZE = '1700x1000'

function fail(message: string): never {
  throw new Error(message)
}

function need(tool: string, how: string) {
  try {
    execFileSync(tool, ['--version'], { stdio: 'ignore' })
  } catch {
    fail(`${tool} is not installed: ${how}`)
  }
}

need('rsvg-convert', 'brew install librsvg')
need('magick', 'brew install imagemagick')

rmSync(work, { recursive: true, force: true })
mkdirSync(work, { recursive: true })

// the driver; what it says goes to the terminal
try {
  execFileSync(
    'vpx',
    [
      path.join(scripts, 'banner.ts'),
      '--size',
      SIZE,
      '--format',
      'png',
      '--shots',
      '1',
      '--scenario',
      path.join(scripts, 'overview.wada'),
      ...process.argv.slice(2),
    ],
    { stdio: 'inherit', cwd: root },
  )
} catch {
  fail('the scenario did not play')
}

const shot = readdirSync(frames).find((f) => f.endsWith('.png'))
if (!shot) fail(`no shot in ${frames}`)
copyFileSync(path.join(frames, shot), path.join(work, 'shot.png'))

const svg = path.join(scripts, 'overview.svg')
if (!existsSync(svg)) fail('no overview.svg')
const [w, h] = SIZE.split('x')
execFileSync('rsvg-convert', ['-w', w!, '-h', h!, '-o', path.join(work, 'notes.png'), svg])
mkdirSync(path.dirname(out), { recursive: true })
execFileSync('magick', [
  path.join(work, 'shot.png'),
  path.join(work, 'notes.png'),
  '-composite',
  out,
])
console.log(`${out}  ${Math.round(statSync(out).size / 1024)} kB`)
