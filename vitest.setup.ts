// Setup of the tests that run in a browser.
//
// `vi.waitFor` gives up after one second unless told otherwise, and many of the tests wait
// for a thing that the machine has to do first: start a sandbox, load the editor, run an
// animation. A second is plenty on an idle machine and nothing at all on a busy one, and the
// full run is a busy machine of its own, with a browser for each project. A wait returns as
// soon as what it waits for is there, so a long limit costs nothing but the time that a real
// failure takes to show. The limit is still given by whoever has a reason for another.
import { vi } from 'vite-plus/test'

/** How long a wait may take when the test does not say. */
const PATIENCE = 10_000

const waitFor = vi.waitFor.bind(vi)
vi.waitFor = ((callback, options) =>
  waitFor(
    callback,
    typeof options === 'number' ? options : { timeout: PATIENCE, ...options },
  )) as typeof vi.waitFor
