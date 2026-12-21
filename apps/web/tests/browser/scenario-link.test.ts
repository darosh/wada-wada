// The app opened from a link that carries a scenario: it is in the panel, and nothing runs.
import { packScenario } from '@wada-wada/scenario'
import { expect, test, vi } from 'vite-plus/test'

test('the scenario of the address is in the panel as the page opens', async () => {
  localStorage.clear()
  history.replaceState(null, '', `#scenario=${await packScenario('newFile\nrun')}`)
  const root = document.createElement('div')
  root.id = 'app'
  document.body.append(root)
  await import('../../src/main.ts')
  await vi.waitFor(
    () =>
      expect(document.querySelector<HTMLTextAreaElement>('[data-scenario] textarea')?.value).toBe(
        'newFile\nrun',
      ),
    20_000,
  )
  expect(location.hash).not.toContain('scenario')
  expect(document.querySelector('[data-note="scenario"]')).toBeNull()
}, 40_000)
