import { expect, test } from 'vite-plus/test'
import { createNoteLog } from '../../src/notelog.ts'

test('a note is open until it is let go, and is forgotten after a while', () => {
  let time = 0
  const log = createNoteLog(() => time)
  log.on('a', 60)
  time = 1
  log.on('a', 64)
  time = 2
  log.off('a', 60)
  expect(log.of('a')).toEqual([
    [60, 0, 2],
    [64, 1, null],
  ])
  // a held note stays however long it is, and one that ended goes after the window
  time = 20
  expect(log.of('a')).toEqual([[64, 1, null]])
  expect(log.of('b')).toEqual([])
  // a release of what was never struck does nothing
  log.off('b', 1)
  expect(log.of('b')).toEqual([])
})
