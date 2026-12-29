// Plays a scenario in the whole app, takes the shots that it asks for, and makes the banner of them:
// `vp run banner` (see the script of the root package.json for its flags, and banner-lib.ts).
//
// The app runs in the installed Chrome, with the GPU, at the size of the flags. The scenario takes a
// shot with `screenshot`, which calls `window.__wadaCapture.shot(name)`: this script puts that on the
// page, and it saves what the window shows. ffmpeg scales the frames and makes the GIF, and
// `img2webp` makes the animated WebP, as `--format` says (one of the two; png keeps the shots only).
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser } from 'playwright'
import { gifArgs, parseOptions, scaleArgs, shotFile, webpArgs, type Options } from './banner-lib.ts'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const web = fileURLToPath(new URL('..', import.meta.url))
/** The shots and what is made of them, kept to look at: made anew by each run, not in git. */
const work = fileURLToPath(new URL('./banner-work', import.meta.url))

class Failure extends Error {}

/** The tool is on the PATH, or says how to get it. */
function need(tool: string, how: string) {
  try {
    execFileSync(tool, ['-version'], { stdio: 'ignore' })
  } catch {
    throw new Failure(`${tool} is not installed: ${how}`)
  }
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number }
      server.close(() => resolve(port))
    })
  })

/** Starts the dev server of the app, in a group of its own so that all of it can be stopped. */
function startServer(port: number): ChildProcess {
  return spawn(
    'vp',
    ['dev', '--port', String(port), '--strictPort', '--bypass-lock', '--logLevel', 'warn'],
    {
      cwd: web,
      stdio: ['ignore', 'inherit', 'inherit'],
      detached: true,
    },
  )
}

async function answers(url: string, server: ChildProcess | undefined, seconds = 90) {
  const end = Date.now() + seconds * 1000
  while (Date.now() < end) {
    if (server && server.exitCode !== null) throw new Failure('the dev server stopped')
    try {
      if ((await fetch(url)).ok) return
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 400))
  }
  throw new Failure(`${url} did not answer in ${seconds} s`)
}

const run = (tool: string, args: string[]) => {
  try {
    execFileSync(tool, args, { stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (error) {
    const { stderr } = error as { stderr?: Buffer }
    throw new Failure(`${tool} failed:\n${stderr?.toString().split('\n').slice(-12).join('\n')}`)
  }
}

/** The scaled file of a frame, by its number from 1: the order of the frames. */
const frameFile = (n: number) => `${String(n).padStart(2, '0')}.png`
/** The pattern of ffmpeg for the files of a folder. */
const pattern = (dir: string) => path.join(dir, '%02d.png')

const kb = (file: string) => `${Math.round(statSync(file).size / 1024)} kB`

async function play(o: Options, url: string, frames: string): Promise<number> {
  const text = readFileSync(path.resolve(root, o.scenario), 'utf8')
  const executablePath =
    process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  let browser: Browser
  try {
    browser = await chromium.launch({
      executablePath,
      headless: !o.headed,
      // nothing is heard; audio may start with no click; the real GPU, also when headless
      args: [
        '--mute-audio',
        '--autoplay-policy=no-user-gesture-required',
        '--use-angle=metal',
        '--enable-gpu',
      ],
    })
  } catch (error) {
    throw new Failure(`Chrome did not start (${executablePath}; set CHROME): ${String(error)}`)
  }
  try {
    const page = await browser.newPage({ viewport: o.size, deviceScaleFactor: 1 })
    page.on('pageerror', (error) => console.warn(`page error: ${error.message}`))
    let taken = 0
    await page.exposeFunction('__wadaShotFile', async (name: string) => {
      const file = path.join(frames, shotFile(++taken, name))
      await page.screenshot({ path: file })
      console.log(`shot ${taken}: ${name}`)
    })
    await page.addInitScript(() => {
      const w = window as unknown as {
        __wadaShotFile(name: string): Promise<void>
        __wadaCapture?: unknown
      }
      w.__wadaCapture = { shot: (name: string) => w.__wadaShotFile(name) }
    })
    await page.goto(url)
    await page.waitForFunction(
      () =>
        !!(window as unknown as { wada?: { scenario?: { play?: unknown } } }).wada?.scenario?.play,
      undefined,
      { timeout: 60_000 },
    )
    const result = await page.evaluate(
      (source) =>
        (
          window as unknown as {
            wada: {
              scenario: {
                play(t: string): Promise<{ ok: boolean; line?: number; message?: string }>
              }
            }
          }
        ).wada.scenario.play(source),
      text,
    )
    if (!result.ok) throw new Failure(`${o.scenario}, line ${result.line}: ${result.message}`)
    return taken
  } finally {
    await browser.close()
  }
}

/** The options of the command line; what is wrong with them is told without a stack. */
function options() {
  try {
    return parseOptions(process.argv.slice(2))
  } catch (error) {
    throw new Failure(error instanceof Error ? error.message : String(error))
  }
}

async function main() {
  const o = options()
  // relative paths are of the repository, wherever the script was started
  o.out = path.resolve(root, o.out)
  const scenario = path.resolve(root, o.scenario)
  need('ffmpeg', 'brew install ffmpeg')
  if (o.format === 'webp') need('img2webp', 'brew install webp')
  if (!existsSync(scenario)) throw new Failure(`no scenario ${o.scenario}`)
  rmSync(work, { recursive: true, force: true })
  const [frames, small] = [path.join(work, 'frames'), path.join(work, 'small')]
  for (const dir of [frames, small]) mkdirSync(dir, { recursive: true })
  let server: ChildProcess | undefined
  const stopServer = () => {
    // the group: `vp` starts the server as a process of its own
    if (server?.pid) {
      try {
        process.kill(-server.pid)
      } catch {
        // it has ended
      }
    }
    server = undefined
  }
  process.once('SIGINT', () => {
    stopServer()
    process.exit(130)
  })
  try {
    let url = o.url
    if (!url) {
      const port = await freePort()
      server = startServer(port)
      url = `http://localhost:${port}/`
    }
    await answers(url, server)
    const taken = await play({ ...o, scenario }, url, frames)
    if (taken === 0) throw new Failure('the scenario took no shot')
    if (o.shots !== undefined && taken !== o.shots)
      throw new Failure(`the scenario took ${taken} shots, ${o.shots} were expected`)
    if (o.format === 'png') {
      console.log(`the shots are in ${frames}`)
      return
    }
    mkdirSync(path.dirname(o.out), { recursive: true })
    run('ffmpeg', scaleArgs(frames, o, pattern(small)))
    if (o.format === 'gif') {
      const gif = gifArgs(pattern(small), o, path.join(work, 'palette.png'))
      run('ffmpeg', gif.palette)
      run('ffmpeg', gif.encode)
    } else {
      const files = Array.from({ length: taken }, (_, i) => path.join(small, frameFile(i + 1)))
      run('img2webp', webpArgs(files, o))
    }
    const made = `${o.out}.${o.format}`
    console.log(`${made}  ${kb(made)}`)
    console.log(`the shots are in ${frames}`)
  } finally {
    stopServer()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Failure ? error.message : error)
  process.exitCode = 1
})
