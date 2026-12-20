// The production build, which browser mode can't load: the sandbox sends a
// function to its iframe as source text, so minifying must not break it.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { build, preview, type PreviewServer } from 'vite-plus'
import { afterAll, beforeAll, describe, expect, test } from 'vite-plus/test'
import { launchOptions } from '../../../../vitest.chrome.ts'

const root = fileURLToPath(new URL('../..', import.meta.url))
const examples = new URL('../../../../examples/', import.meta.url)

/** The examples are in the menu of the hexagon. */
const pickExample = async (page: Page, name: string) => {
  await page.click('[data-action="menu"]')
  await page.click('[data-menu-path="Examples"]')
  const folder = name.split('/').slice(0, -1).join('/')
  if (folder) await page.click(`[data-menu-path="Examples/${folder}"]`)
  await page.click(`[data-example="${name}"]`)
}

describe.skipIf(!existsSync(examples))('production build', () => {
  const outDir = mkdtempSync(path.join(tmpdir(), 'wada-build-'))
  const common = { root, logLevel: 'error', build: { outDir, emptyOutDir: true } } as const
  let server: PreviewServer
  let browser: Browser

  beforeAll(async () => {
    // Vitest sets NODE_ENV to "test", which would make this a development build
    process.env.NODE_ENV = 'production'
    await build(common)
    server = await preview({ ...common, preview: { port: 0 } })
    browser = await chromium.launch(launchOptions)
  })
  afterAll(async () => {
    await browser?.close()
    await server?.close()
    rmSync(outDir, { recursive: true, force: true })
  })

  test('carries the examples with their README, but not the fixtures or the developer documents', () => {
    const listed: string[] = JSON.parse(
      readFileSync(path.join(outDir, 'examples/index.json'), 'utf8'),
    )
    expect(listed.length).toBeGreaterThan(0)
    expect(listed.every((file) => file.endsWith('.js'))).toBe(true)
    expect(listed.filter((file) => /^(test|dev)\//.test(file))).toEqual([])
    expect(existsSync(path.join(outDir, 'examples/README.md'))).toBe(true)
    expect(existsSync(path.join(outDir, 'examples/test'))).toBe(false)
    expect(existsSync(path.join(outDir, 'examples/dev'))).toBe(false)
  })

  test('runs the examples', async () => {
    const page = await browser.newPage({ viewport: { width: 1600, height: 950 } })
    await page.goto(server.resolvedUrls!.local[0]!)
    await page.locator('canvas, .note').first().waitFor({ state: 'attached' })
    /** The ids of the nodes that the 3D view has. */
    const found = () =>
      page.evaluate(() =>
        Object.keys(
          (
            document.querySelector('[data-view="3d"]') as HTMLElement & {
              view?: { cells(): Record<string, unknown> }
            }
          ).view?.cells() ?? {},
        ),
      )
    for (const [example, nodes] of [
      ['formant', 16],
      ['all-types', 25],
    ] as const) {
      await pickExample(page, example)
      await page.click('[data-action="run"]')
      await expect
        .poll(async () => (await found()).length, { timeout: 10_000 })
        .toBeGreaterThanOrEqual(nodes)
      expect(await page.locator('.errors').count()).toBe(0)
      // the graph comes in pieces: muting while it does leaves some nodes out ('mixed')
      await expect
        .poll(() => page.locator('[data-note="loading"]').count(), { timeout: 10_000 })
        .toBe(0)
      // what mutes is a function that is sent into the iframe too
      await page.keyboard.press('m')
      await expect
        .poll(() => page.locator('[data-action="mute"]').getAttribute('aria-pressed'), {
          timeout: 5000,
        })
        .toBe('true')
      expect(await page.locator('.errors').count()).toBe(0)
      await page.keyboard.press('m')
    }
    // the library handling is sent into the iframe the same way. Needs network access.
    await pickExample(page, 'external-tone')
    await page.click('[data-action="run"]')
    await expect
      .poll(async () => (await found()).includes('plucky/lfcf/output/worklet'), { timeout: 10_000 })
      .toBe(true)
    expect(await page.locator('.errors').count()).toBe(0)
    // an ES module library whose effects are not AudioNodes. Needs network access.
    await pickExample(page, 'external-tuna')
    await page.click('[data-action="run"]')
    await expect
      .poll(async () => (await found()).length, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(10)
    expect(await page.locator('.errors').allInnerTexts()).toEqual([])
  })
})
