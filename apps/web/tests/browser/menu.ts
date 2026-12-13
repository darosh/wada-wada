// The examples are in the menu of the hexagon.
import { userEvent } from 'vite-plus/test/browser/context'

const click = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return userEvent.click(element)
}

/** Loads an example as a user would, and leaves the menu closed. */
export async function loadExample(name: string) {
  if (!document.querySelector('[data-menu]')) await click('[data-action="menu"]')
  await click('[data-menu-item="Load example"]')
  await click(`[data-example="${name}"]`)
}

/** The examples that the menu offers. */
export async function exampleNames() {
  await click('[data-action="menu"]')
  await click('[data-menu-item="Load example"]')
  const names = [...document.querySelectorAll<HTMLElement>('[data-example]')].map(
    (e) => e.dataset.example!,
  )
  await click('[data-action="menu"]')
  return names
}
