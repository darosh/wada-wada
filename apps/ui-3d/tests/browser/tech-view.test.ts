import { expect, test, vi } from 'vite-plus/test'
import { page, userEvent } from 'vite-plus/test/browser/context'
import { createView } from '../../src/index.ts'
import { drone, frames, idle, mount, pinView } from './view-helpers.ts'

pinView()

test('d swaps the discs for boxes, which can be picked, and back', async () => {
  const errors = vi.spyOn(console, 'error')
  const onselect = vi.fn()
  const element = mount()
  const view = await createView(element, { onselect })
  const canvas = element.querySelector('canvas')!
  const picture = async () => {
    await frames(3)
    return page.elementLocator(canvas).screenshot({ save: false })
  }
  view.update({ ...idle, graph: drone })
  const discs = await picture()
  const disc = view.locate('gain')!
  view.update({ ...idle, graph: drone, technical: true })
  const boxes = await picture()
  expect(boxes).not.toBe(discs)
  const box = view.locate('gain')!
  expect(box).toBeDefined()
  expect(box).not.toEqual(disc)
  await userEvent.click(canvas, { position: box })
  expect(onselect).toHaveBeenCalledWith('gain', false)
  view.update({ ...idle, graph: drone, technical: false })
  expect(await picture()).toBe(discs)
  // nothing, and a swap with nothing in the graph
  view.update({ ...idle, technical: true })
  await frames(2)
  expect(view.locate('gain')).toBeUndefined()
  view.update({ ...idle, technical: false })
  view.destroy()
  expect(errors).not.toHaveBeenCalled()
})
