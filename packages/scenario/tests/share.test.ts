import { describe, expect, test } from 'vite-plus/test'
import { packText, unpackText } from '../src/index.ts'

describe('a scenario in a link', () => {
  const text = 'newFile\nadd GainNode as $g\n# gain → 0,5 ♫\nrun\n'.repeat(20)

  test('comes back as it was, from letters that need no escaping', async () => {
    const packed = await packText(text)
    expect(packed).toMatch(/^[\w-]+$/)
    expect(packed.length).toBeLessThan(text.length / 2)
    expect(await unpackText(packed)).toBe(text)
  })

  test('is gzip, in base64url', async () => {
    expect(await packText('run')).toMatch(/^H4sI/)
  })

  test('a broken one is refused', async () => {
    await expect(unpackText('not-a-scenario')).rejects.toThrow()
    await expect(unpackText((await packText(text)).slice(0, 20))).rejects.toThrow()
  })
})
