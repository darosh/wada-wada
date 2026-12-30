// The Pixi application of the 3D view, and the 3D view in it, lit by a sun.

import { DirectionalLight, View3D } from '@pixi/3d'
import { Application, RendererType } from 'pixi.js'
import type { Theme } from './theme.ts'

export async function startApp(element: HTMLElement, first: Theme, antialias = true) {
  const app = new Application()
  await app.init({
    resizeTo: element,
    antialias,
    autoDensity: true,
    resolution: Math.min(devicePixelRatio, 2),
    background: first.background,
  })
  if (app.renderer.type === RendererType.CANVAS) {
    app.destroy(true)
    throw new Error('this browser gives no WebGL or WebGPU')
  }
  element.append(app.canvas)
  // Pixi listens passively: a pinch, which is a wheel with Ctrl, would zoom the page too
  app.canvas.addEventListener('wheel', (event) => event.preventDefault(), { passive: false })

  const view = new View3D({
    autoResize: true,
    // Options to consider
    // toneMapping: 'aces',
    // toneMapping: 'reinhard',
    // toneMapping: 'uncharted2',
    environment: { skyColor: first.sky, groundColor: first.ground, intensity: 0.9 },
  })
  const sun = new DirectionalLight({ intensity: 2 })
  sun.rotation.set(-0.7, 0.5, 0)
  view.root.addChild(sun)
  return { app, view }
}
