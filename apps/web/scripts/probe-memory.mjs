// Memory and slow frames of the running app, in a headless Chrome of its own:
// examples are loaded and played one after another, then switched quickly.
// Start the dev server first. `vp node scripts/probe-memory.mjs [steps] [url]`
//
// Each sandbox is a process of its own, which Chrome keeps for about 10 s after its
// iframe is gone. So `renderers` and `total` go up with quick switching, and come down.
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'

const STEPS = Number(process.argv[2] ?? 30)
const URL = process.argv[3] ?? 'http://localhost:5173/'

const browser = await chromium.launch({
  executablePath:
    process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  // the real GPU, also when headless
  args: ['--mute-audio', '--use-angle=metal', '--enable-gpu'],
})
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } })
await page.goto(URL)
await page.waitForSelector('canvas')
const cdp = await page.context().newCDPSession(page)
await cdp.send('Performance.enable')
const system = await browser.newBrowserCDPSession()

await page.evaluate(() => {
  window.slow = []
  let last = performance.now()
  const tick = (now) => {
    if (now - last > 25) window.slow.push(Math.round(now - last))
    last = now
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
})

/** Resident memory of a process in MB, or 0 when it is gone. */
function sizeOf(id) {
  try {
    return Number(execFileSync('ps', ['-o', 'rss=', '-p', String(id)]).toString()) / 1024
  } catch {
    return 0
  }
}

async function report(label) {
  await cdp.send('HeapProfiler.collectGarbage')
  const { metrics } = await cdp.send('Performance.getMetrics')
  const heap = metrics.find((m) => m.name === 'JSHeapUsedSize').value / 2 ** 20
  const { processInfo } = await system.send('SystemInfo.getProcessInfo')
  const sizes = processInfo
    .filter((p) => p.type === 'renderer')
    .map((p) => sizeOf(p.id))
    .filter(Boolean)
  const gpu = processInfo.filter((p) => p.type === 'GPU').reduce((sum, p) => sum + sizeOf(p.id), 0)
  const slow = await page.evaluate(() => window.slow.splice(0))
  console.log(
    label.padEnd(14),
    `heap ${heap.toFixed(0)} MB, renderers ${sizes.length} total`,
    `${sizes.reduce((a, b) => a + b, 0).toFixed(0)} MB, GPU ${gpu.toFixed(0)} MB,`,
    `slow frames ${slow.length}${slow.length ? ` (worst ${Math.max(...slow)} ms)` : ''}`,
  )
}

await report('start')
for (let i = 1; i <= STEPS; i++) {
  await page.keyboard.press('m')
  await page.waitForTimeout(3000)
  await page.keyboard.press('Space')
  await page.waitForTimeout(2000)
  await page.keyboard.press('Space')
  if (i % 5 === 0) await report(`example ${i}`)
}
for (let i = 0; i < 20; i++) {
  await page.keyboard.press('m')
  await page.waitForTimeout(300)
}
await report('20 quickly')
await page.waitForTimeout(15_000)
await report('15 s later')
await browser.close()
