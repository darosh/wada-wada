import { expect, test, vi } from 'vite-plus/test'
import { page, userEvent } from 'vite-plus/test/browser/context'
import { createView } from '../../src/index.ts'
import { drone, idle, laidOut, mount, pinView } from './view-helpers.ts'

pinView()

test('d swaps the discs for boxes, which can be picked, and back', async () => {
  const errors = vi.spyOn(console, 'error')
  const onselect = vi.fn()
  const onbuilding = vi.fn()
  const element = mount()
  const view = await createView(element, { onselect, onbuilding })
  const canvas = element.querySelector('canvas')!
  const picture = async () => {
    await laidOut(onbuilding)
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
  await laidOut(onbuilding)
  expect(view.locate('gain')).toBeUndefined()
  view.update({ ...idle, technical: false })
  view.destroy()
  expect(errors).not.toHaveBeenCalled()
})

test('the boxes are laid out after the swap shows, which is told, and kept for the way back', async () => {
  const [onselect, onbuilding] = [vi.fn(), vi.fn()]
  const view = await createView(mount(), { onselect, onbuilding })
  view.update({ ...idle, graph: drone })
  view.update({ ...idle, graph: drone, technical: true })
  // answered at once: nothing is laid out yet, and who asked is told
  expect(onbuilding).toHaveBeenLastCalledWith(true)
  expect(view.locate('gain')).toBeUndefined()
  await laidOut(onbuilding)
  expect(onbuilding).toHaveBeenLastCalledWith(false)
  const box = view.locate('gain')!
  expect(box).toBeDefined()
  // back and forth again: the same boxes in the same places, with nothing to wait for
  onbuilding.mockClear()
  view.update({ ...idle, graph: drone, technical: false })
  view.update({ ...idle, graph: drone, technical: true })
  expect(onbuilding).not.toHaveBeenCalled()
  expect(view.locate('gain')).toEqual(box)
  view.destroy()
})

test('leaving the boxes while they are laid out drops the half built, and they come whole later', async () => {
  const [onselect, onbuilding] = [vi.fn(), vi.fn()]
  const view = await createView(mount(), { onselect, onbuilding })
  view.update({ ...idle, graph: drone })
  view.update({ ...idle, graph: drone, technical: true })
  expect(onbuilding).toHaveBeenLastCalledWith(true)
  // back to the honeycomb before the first slice of the build runs
  view.update({ ...idle, graph: drone, technical: false })
  await laidOut(onbuilding)
  expect(onbuilding).toHaveBeenLastCalledWith(false)
  expect(view.locate('gain')).toBeDefined()
  view.update({ ...idle, graph: drone, technical: true })
  await laidOut(onbuilding)
  const box = view.locate('gain')!
  expect(box).toBeDefined()
  view.update({ ...idle, graph: drone, technical: false })
  view.update({ ...idle, graph: drone, technical: true })
  expect(view.locate('gain')).toEqual(box)
  view.destroy()
})
