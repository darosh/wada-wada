// The tests of the camera measure it a few frames after the hand: with no gimbal it is where it was
// asked to be. `gimbal.test.ts` puts it back.
import { CAMERA } from '../../src/config.ts'

CAMERA.gimbal = 0
