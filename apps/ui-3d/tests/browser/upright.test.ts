import { expect, test } from 'vite-plus/test'
import { drag, frames, knobs, pinView } from './view-helpers.ts'

pinView()

test('a camera that comes home a little short of straight down still lets a value be edited', async () => {
  const { on, view, canvas, show } = await knobs()
  const home = view.pose()!
  // the turn of the camera is taken over again only after a quarter of a degree: a turn that ends
  // short of it (as the way back of the autopilot does) must not leave the nodes lying
  for (const tilt of [0.5, 0.2]) {
    view.putAt({ ...home, tilt })
    await show()
    await frames(3)
  }
  view.putAt(home)
  await show()
  await frames(3)
  const start = view.locate('filter')!
  await drag(canvas, start, [120, 0])
  expect(on.onedit).toHaveBeenCalled()
  view.destroy()
})
