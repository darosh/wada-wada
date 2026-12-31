import { afterEach, describe, expect, test, vi } from 'vite-plus/test'
import {
  createJigGui,
  guiHandler,
  aboutRows,
  wamGui,
  wamPanel,
  wamPorts,
  type Gui,
} from '../src/index.ts'
import { bypass, gain, inside, insideAll, mode, node, port, profile } from './fixtures.ts'

const SKIN_URL = 'https://example.org/plugins/echo/skin.html'
const EDITOR_URL = 'https://example.org/plugins/echo/ui.html'
const resource = (location: string) => ({ location, integrity: 'sha384-x' })
const HTML_SKIN = `<!doctype html><html><body><label for="g">Gain</label><input id="g" type="range" data-param="gain"><output data-param-text="gain"></output></body></html>`
const SVG_SKIN_URL = 'https://example.org/plugins/echo/skin.ttl'
const ART_URL = 'https://example.org/plugins/echo/art.svg'
const TTL = `@base <${SVG_SKIN_URL}> .
@prefix jig: <http://purl.org/stuff/jigdaw/> .
<> jig:artwork <#art> ; jig:control <#c> .
<#art> jig:location <art.svg> ; jig:integrity "sha384-x" .
<#c> a jig:RotaryControl ; jig:boundSymbol "gain" ; jig:element "knob" ; jig:angleMin -135 ; jig:angleMax 135 .`
const ART = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g id="knob"><circle cx="50" cy="50" r="20"/></g></svg>`
const EDITOR = `<!doctype html><html><body><script>parent.postMessage({type:'ready'},'*')</script></body></html>`

describe('createJigGui', () => {
  let gui: Gui | undefined
  afterEach(() => {
    gui?.dispose()
    gui?.element.remove()
    gui = undefined
  })
  const open = async (made: ReturnType<typeof node>) => {
    gui = await createJigGui(made.node)
    if (gui) document.body.append(gui.element)
    return gui
  }

  test('is nothing for a plugin with no ports, no skin and no editor', async () => {
    expect(await open(node(profile()))).toBeUndefined()
  })

  test('makes the controls of the ports that no skin draws, and a line for what a control does', async () => {
    const made = node(profile({ ports: [gain, bypass, mode] }), {}, { gain: -6 })
    const g = (await open(made))!
    const params = g.element.querySelector<HTMLElement>('[data-part=params]')!
    expect(params.dataset.label).toBe('Params')
    const panel = g.element.firstElementChild as HTMLElement
    expect(insideAll(panel, '.control')).toHaveLength(3)
    // the value of the node is shown, not the default
    expect(
      inside<HTMLInputElement>(panel, '#jig-gen1-gain'.replace('1', String(panelNumber(panel))))
        .value,
    ).toBe('-6')
    const line = g.element.lastElementChild as HTMLElement
    expect(line.getAttribute('aria-hidden')).toBe('true')
    panel.shadowRoot!.querySelector('.control')!.dispatchEvent(new Event('pointerenter'))
    expect(line.textContent).toBe('Gain How loud.')
    panel.shadowRoot!.querySelector('.control')!.dispatchEvent(new Event('pointerleave'))
    expect(line.textContent).toBe('')
    // a port with no description says nothing
    insideAll(panel, '.control')[2]!.dispatchEvent(new Event('pointerenter'))
    expect(line.textContent).toBe('')
  })

  test('sets the parameter of the node when a control is used, and a choice is whole', async () => {
    const made = node(profile({ ports: [gain, mode] }))
    const g = (await open(made))!
    const panel = g.element.firstElementChild as HTMLElement
    const range = insideAll<HTMLInputElement>(panel, 'input[type=range]')[0]!
    range.value = '3'
    range.dispatchEvent(new Event('input'))
    expect(made.parameters.get('gain')!.value).toBe(3)
    const select = inside<HTMLSelectElement>(panel, 'select')
    select.value = '2'
    select.dispatchEvent(new Event('change'))
    expect(made.parameters.get('mode')!.value).toBe(2)
  })

  test('follows what changes the parameters elsewhere', async () => {
    const made = node(profile({ ports: [gain] }))
    const g = (await open(made))!
    const panel = g.element.firstElementChild as HTMLElement
    made.parameters.get('gain')!.value = -12
    await vi.waitFor(() => expect(inside<HTMLInputElement>(panel, 'input').value).toBe('-12'))
  })

  test('draws the ports of an HTML skin, and the controls of the others beside it', async () => {
    const made = node(
      profile({
        ports: [gain, bypass],
        skin: { ...resource(SKIN_URL), mediaType: 'text/html' },
      }),
      { [SKIN_URL]: HTML_SKIN },
    )
    const g = (await open(made))!
    // the skin, the controls of the rest, and the line
    expect(g.element.children).toHaveLength(3)
    const [skin, rest] = [...g.element.children] as HTMLElement[]
    expect(inside(skin!, 'input[type=range]')).toBeTruthy()
    expect(insideAll(rest!, '.control')).toHaveLength(1)
    expect(inside(rest!, 'label').textContent).toBe('Bypass')
    inside<HTMLInputElement>(skin!, 'input').value = '3'
    inside(skin!, 'input').dispatchEvent(new Event('input'))
    expect(made.parameters.get('gain')!.value).toBe(3)
    await vi.waitFor(() => expect(inside(skin!, 'output').textContent).toBe('3 dB'))
  })

  test('draws an SVG skin, with its artwork found next to it', async () => {
    const made = node(
      profile({ ports: [gain], skin: { ...resource(SVG_SKIN_URL), mediaType: 'text/turtle' } }),
      { [SVG_SKIN_URL]: TTL, [ART_URL]: ART },
    )
    const g = (await open(made))!
    // the skin draws the one port, so there are no loose controls and no line
    expect(g.element.children).toHaveLength(1)
    expect(inside(g.element.firstElementChild as HTMLElement, 'svg')).toBeTruthy()
    // the skin has its places once it is in the document, and the observer makes them
    await vi.waitFor(() =>
      expect(inside(g.element.firstElementChild as HTMLElement, '.skin-hit').style.width).not.toBe(
        '',
      ),
    )
  })

  test('keeps the controls when the skin cannot be fetched, and says so', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const made = node(
      profile({ ports: [gain], skin: { ...resource(SKIN_URL), mediaType: 'text/html' } }),
    )
    const g = (await open(made))!
    expect(insideAll(g.element.firstElementChild as HTMLElement, '.control')).toHaveLength(1)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Echo: the skin is not used'))
    warn.mockRestore()
  })

  test('keeps the controls when the skin breaks the rules of a skin', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const made = node(
      profile({ ports: [gain], skin: { ...resource(SKIN_URL), mediaType: 'text/html' } }),
      { [SKIN_URL]: '<script></script>' },
    )
    try {
      const g = (await open(made))!
      expect(insideAll(g.element.firstElementChild as HTMLElement, '.control')).toHaveLength(1)
    } finally {
      warn.mockRestore()
    }
  })

  test('says what a skin did not honour', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const made = node(
      profile({ ports: [gain], skin: { ...resource(SKIN_URL), mediaType: 'text/html' } }),
      { [SKIN_URL]: '<input type="range" data-param="nope">' },
    )
    await open(made)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Echo: skin: input[1]'))
    warn.mockRestore()
  })

  test('shows the editor of the plugin under the controls, and ends it with the window', async () => {
    const made = node(profile({ ports: [gain], ui: resource(EDITOR_URL) }), {
      [EDITOR_URL]: EDITOR,
    })
    const g = (await open(made))!
    const frame = g.element.querySelector<HTMLIFrameElement>('iframe')!
    expect(g.element.lastElementChild).toBe(frame)
    expect(frame.dataset).toMatchObject({ part: 'editor', label: 'GUI' })
    // the room between the controls and the editor goes with the controls
    expect((g.element.children[1] as HTMLElement).style.marginBottom).toBe('12px')
    await vi.waitFor(() => expect(made.listening()).toBe(1))
    g.dispose()
    expect(made.listening()).toBe(0)
  })

  test('is the window of an editor alone when it has no ports', async () => {
    const made = node(profile({ ui: resource(EDITOR_URL) }), { [EDITOR_URL]: EDITOR })
    const g = (await open(made))!
    expect(g.element.children).toHaveLength(1)
    expect(g.element.firstElementChild!.tagName).toBe('IFRAME')
  })

  test('relays to the processor what an editor says, and the other way round', async () => {
    const made = node(profile({ ui: resource(EDITOR_URL) }), {
      [EDITOR_URL]: `<!doctype html><html><body><script>
          addEventListener('message', (e) => { if (e.data.type === 'plugin') parent.postMessage({ type: 'plugin', payload: { echo: e.data.payload } }, '*') })
          parent.postMessage({ type: 'ready' }, '*')
          parent.postMessage({ type: 'plugin', payload: 'up' }, '*')
        </script></body></html>`,
    })
    await open(made)
    await vi.waitFor(() => expect(made.sent).toEqual(['up']))
    made.say('ping')
    await vi.waitFor(() => expect(made.sent).toEqual(['up', { echo: 'ping' }]))
  })
})

/** The number that the panel was given in its ids. */
function panelNumber(panel: HTMLElement) {
  return /jig-gen(\d+)-gain/.exec(panel.shadowRoot!.innerHTML)![1]!
}

const host = (over: Partial<Parameters<typeof guiHandler.window>[1]> = {}) => ({
  key: 'k',
  params: {},
  setParam: vi.fn(),
  ...over,
})
const jig = () => node(profile({ ports: [gain] })).node

describe('guiHandler', () => {
  const wam = {} as AudioNode

  test('makes the window of a Jig from its ports', async () => {
    const window = (await guiHandler.window(jig(), host()))!
    expect(window.element).toBeTruthy()
    window.dispose?.()
  })

  test('makes the window of a module from the parameters that it says it has', async () => {
    const setParam = vi.fn()
    const window = (await guiHandler.window(
      wam,
      host({ params: { level: { min: 0, max: 1, default: 0.5, type: 'float' } }, setParam }),
    ))!
    const input = inside<HTMLInputElement>(
      window.element.firstElementChild as HTMLElement,
      '#wam-k-level',
    )
    input.value = '0.7'
    input.dispatchEvent(new Event('input'))
    expect(setParam).toHaveBeenCalledWith('level', 0.7)
    window.update!('level', 0.2)
    expect(input.value).toBe('0.2')
  })

  test('makes the window of a module that has only its own GUI', async () => {
    const own = document.createElement('div')
    const window = (await guiHandler.window(wam, host({ own })))!
    expect(window.element.firstElementChild).toBe(own)
  })

  test('has no window for a module that has nothing to show, or an unknown kind of node', async () => {
    expect(await guiHandler.window(wam, host())).toBeUndefined()
    // what has a profile but no way to make a window is no Jig
    const half = { profile: { label: 'x' } } as unknown as AudioNode
    expect(await guiHandler.window(half, host())).toBeUndefined()
  })

  test('tells what a Jig says of itself, and nothing of a module', () => {
    const made = jig()
    expect(guiHandler.info(made)).toEqual(aboutRows((made as any).profile))
    expect(guiHandler.info(wam)).toBeUndefined()
  })
})

test('the package names what it makes', () => {
  expect(typeof wamGui).toBe('function')
  expect(typeof wamPanel).toBe('function')
  expect(wamPorts({})).toEqual([])
  expect(port('p').symbol).toBe('p')
})

test('tells the host how to make windows when it loads beside one', async () => {
  const seen: unknown[] = []
  ;(globalThis as any).__w = { guiHandler: (h: unknown) => seen.push(h) }
  vi.resetModules()
  const fresh = await import('../src/index.ts?again' as string)
  expect(seen).toEqual([fresh.guiHandler])
  delete (globalThis as any).__w
})
