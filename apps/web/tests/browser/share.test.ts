import { describe, expect, test } from 'vite-plus/test'
import { packText, unpackText } from '../../src/share/share.ts'

async function gzipLink(text: string) {
  const stream = new Blob([new TextEncoder().encode(text)])
    .stream()
    .pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}

describe('a scenario in a link', () => {
  const text = 'newFile\nadd GainNode as $g\n# gain → 0,5 ♫\nrun\n'.repeat(20)

  test('comes back as it was, from letters that need no escaping', async () => {
    const packed = await packText(text)
    expect(packed).toMatch(/^[\w-]+$/)
    expect(packed.length).toBeLessThan(text.length / 8)
    expect(await unpackText(packed)).toBe(text)
  })

  test('nothing, and what is not text in the usual sense', async () => {
    for (const odd of ['', 'run', '\0', 'ä'.repeat(300), '😀 \r\n\t']) {
      expect(await unpackText(await packText(odd))).toBe(odd)
    }
  })

  test('is version 1 of the token list, in base64url', async () => {
    // 0x01 0x?? ...: the first letter is A, the second one a letter from the check byte
    expect(await packText('run')).toMatch(/^A/)
  })

  // Frozen: a link made once has to open as long as the app does. If this fails, the dictionary, the model or the
  // framing changed. Do not edit the link. Make the change a new version and keep the old one readable.
  test('a link made with version 1 still opens', async () => {
    const golden = 'Ab9ezDcP0UkpWTNRddjQuOTT2p8QRWw3yFdOTXF7sjk3c3iFLZqDG_sxxw'
    const was =
      'newFile\nadd GainNode as $g\nconnect $g destination\n# gain → 0,5 ♫\nsetParam $g gain 0.5\nrun\n'
    expect(await unpackText(golden)).toBe(was)
    expect(await packText(was)).toBe(golden)
  })

  test('a link from before, gzip, still opens', async () => {
    const link = await gzipLink(text)
    expect(link).toMatch(/^H4sI/)
    expect(await unpackText(link)).toBe(text)
  })

  test('a broken one is refused', async () => {
    await expect(unpackText('not-a-scenario')).rejects.toThrow()
    await expect(unpackText('')).rejects.toThrow()
    const packed = await packText(text + ' and more, not at all alike '.repeat(5))
    await expect(unpackText(packed.slice(0, packed.length - 8))).rejects.toThrow()
    await expect(
      unpackText(`${packed.slice(0, 10)}${packed[10] === 'A' ? 'B' : 'A'}${packed.slice(11)}`),
    ).rejects.toThrow()
  })

  test('a link of a version we do not know says so', async () => {
    const bytes = Uint8Array.from([9, 0, 0, 0])
    const link = btoa(String.fromCharCode(...bytes)).replace(/=+$/, '')
    await expect(unpackText(link)).rejects.toThrow()
  })
})
