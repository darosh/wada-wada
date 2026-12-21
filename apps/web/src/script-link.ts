// The script as a link, `#script=…`: made to be shared, and opened from the address.

import { packText, unpackText } from '@wada-wada/scenario'
import { copyLink } from './browser.ts'
import { listSlots, readSlot } from './slots.ts'

/** Copies a link that opens the app with this script. Gives what to say of it. */
export async function shareScript(code: string) {
  const { copied } = await copyLink(packText(code).then((packed) => `script=${packed}`))
  return copied ? 'Script link copied' : 'The script link is in the address bar'
}

/**
 * Reads the script of the address, when it has one. It goes to the slot that has it already, or
 * is to get a new one. It runs no more than any other that is loaded: playing is for the user.
 */
export function openScriptLink(page: {
  openSlot: (n: number) => void
  keep: (code: string) => void
  failed: (message: string) => void
}) {
  const packed = /^#script=(.*)$/.exec(location.hash)?.[1]
  if (packed === undefined) return false
  unpackText(packed).then(
    (code) => {
      const kept = listSlots().find((n) => readSlot(n)?.code === code)
      if (kept === undefined) page.keep(code)
      else page.openSlot(kept)
    },
    () => page.failed('This script link cannot be read'),
  )
  return true
}
