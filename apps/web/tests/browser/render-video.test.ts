// A video rendered offline: exact frame times, the sound of the render, the same frames every time.
import { createView } from '@wada-wada/ui-3d'
import { ALL_FORMATS, BlobSource, EncodedPacketSink, Input } from 'mediabunny'
import { afterEach, expect, test } from 'vite-plus/test'
import { planOf } from '../../src/render/plan.ts'
import {
  renderVideo,
  RenderRefused,
  type RenderDeps,
  type RenderView,
} from '../../src/render/renderer.ts'
import { Session } from '../../src/session.svelte.ts'

const CODE = `const ctx = new AudioContext()
const osc = new OscillatorNode(ctx, { frequency: 330 })
const amp = new GainNode(ctx, { gain: 0.4 })
osc.connect(amp).connect(ctx.destination)
osc.start()
`

let session: Session | undefined
afterEach(() => {
  session?.dispose()
  session = undefined
  document.body.replaceChildren()
})

const hash = (canvas: HTMLCanvasElement) => {
  const text = canvas.toDataURL('image/png')
  let sum = 0
  for (let i = 0; i < text.length; i++) sum = (sum * 31 + text.charCodeAt(i)) >>> 0
  return `${text.length}:${sum}`
}

/** A render of the code for the length of the scenario that `play` acts out. */
async function setup(code = CODE, over: Partial<RenderDeps> = {}, seconds = 2) {
  session = new Session()
  const element = document.createElement('div')
  element.style.cssText = 'position: fixed; left: 0; top: 0; width: 800px; height: 600px'
  document.body.append(element)
  const view = await createView(element, { onselect: () => {} })
  const hashes: string[] = []
  const saved: Blob[] = []
  const canvas = () => element.querySelector('canvas') ?? undefined
  const renderView: RenderView = {
    beginRender: (shape, fps) => view.beginRender(shape, fps),
    renderFrame: () => {
      const drawn = view.renderFrame()
      hashes.push(hash(drawn))
      return drawn
    },
    endRender: () => view.endRender(),
    canvas,
  }
  const controller = new AbortController()
  const deps: RenderDeps = {
    session: session!,
    view: () => renderView,
    code: () => code,
    shape: { width: 270, height: 480 },
    fps: 30,
    fadeOut: false,
    play: async (_scenario, hooks) => {
      await hooks.run()
      for (let s = 0; s < seconds; s++) await hooks.sleep(1000)
      hooks.stop()
      return { ok: true }
    },
    feed: () => {
      view.update({
        graph: session!.graph,
        selected: [],
        playing: true,
        errors: 0,
        document: 0,
      })
      view.live(session!.live)
    },
    save: (blob) => (saved.push(blob), 'render.mp4'),
    onProgress: () => {},
    signal: controller.signal,
    ...over,
  }
  return { deps, hashes, saved, controller, view, plan: planOf(undefined, seconds) }
}

test('it renders an MP4 of 60 frames whose times are n/30, with 2 s of sound', async () => {
  const { deps, saved, plan } = await setup()
  expect(await renderVideo(deps, plan)).toBe('render.mp4')
  expect(saved).toHaveLength(1)
  const input = new Input({ source: new BlobSource(saved[0]!), formats: ALL_FORMATS })
  const video = (await input.getPrimaryVideoTrack())!
  const times: number[] = []
  for await (const packet of new EncodedPacketSink(video).packets()) times.push(packet.timestamp)
  expect(times).toHaveLength(60)
  times.sort((a, b) => a - b)
  for (const [n, t] of times.entries()) expect(Math.abs(t - n / 30)).toBeLessThan(1e-4)
  const audio = (await input.getPrimaryAudioTrack())!
  expect(Math.abs((await audio.computeDuration()) - 2)).toBeLessThan(0.06)
  expect(session!.playing).toBe(false)
  expect(session!.render).toBe(false)
})

test('two renders of one scenario draw the same frames', async () => {
  const one = await setup()
  await renderVideo(one.deps, one.plan)
  session?.dispose()
  document.body.replaceChildren()
  const two = await setup()
  await renderVideo(two.deps, two.plan)
  expect(two.hashes).toHaveLength(60)
  const differ = two.hashes.flatMap((h, n) => (h === one.hashes[n] ? [] : [n]))
  expect(differ).toEqual([])
})

test('stopping in the middle saves nothing and gives the session back', async () => {
  const { deps, saved, controller, plan } = await setup(CODE, {}, 20)
  let seen = 0
  deps.onProgress = () => {
    if (++seen === 10) controller.abort()
  }
  expect(await renderVideo(deps, plan)).toBeUndefined()
  expect(saved).toHaveLength(0)
  expect(session!.playing).toBe(false)
  expect(session!.render).toBe(false)
})

test('a scenario that fails ends the render with its line', async () => {
  const { deps, plan } = await setup(CODE, {
    play: async (_s, hooks) => {
      await hooks.run()
      return { ok: false, line: 3, message: 'no such node' }
    },
  })
  await expect(renderVideo(deps, plan)).rejects.toThrow(/line 3: no such node/)
})

test('a script that cannot be rendered is refused with its reason, and nothing is encoded', async () => {
  const { deps, saved, plan } = await setup(`${CODE}requestAnimationFrame(() => {})\n`)
  await expect(renderVideo(deps, plan)).rejects.toBeInstanceOf(RenderRefused)
  expect(saved).toHaveLength(0)
})
