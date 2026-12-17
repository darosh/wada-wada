import { expect, test } from 'vite-plus/test'
import { classLabels } from '../src/index.ts'

test('a class is labelled by the tag of the comment above it', () => {
  const code = `/** @label |x| */
class Rectify extends Shaper {}
/**
 * Steps.
 * @label ■▄
 */
export class Steps extends Shaper {}
/** no tag */
class Plain extends GainNode {}
class Bare extends GainNode {}`
  expect(classLabels(code)).toEqual({ Rectify: '|x|', Steps: '■▄' })
})

test('a tag does not reach over to the next class', () => {
  expect(classLabels('/** @label A */\nconst x = 1\nclass B {}')).toEqual({})
})
