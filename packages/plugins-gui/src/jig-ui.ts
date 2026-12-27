// The editor of a Jig (`jig:ui`): a page of the plugin, in a frame of its own that is sandboxed, and
// that is told the parameters by messages (messaging.md of the spec, section 2). It gets no node, no
// port, no context: what it asks for is a request, which is applied here and answered with the
// value that was applied.
//
// The page is the bytes that were checked against the digest of the profile, as `srcdoc`: the frame
// has no origin of its own to be fetched from, and what runs is what was checked. The frame is
// opaque (`allow-scripts` and no `allow-same-origin`), and so is the page that makes it, so a
// message to it cannot name an origin. The bridge of the spec learns the origin of the host from
// `init` and writes it in every message, which the opaque one refuses. A few lines before the page
// give it an origin that it can name, and a `parent` that sends to the real one.
import type { JigPort, JigProfile } from '@wada-wada/plugins'
import { editorSheet, type JigTheme } from './jig-theme.ts'

/** How tall a frame may ask to be, in CSS pixels. */
export const FRAME_HEIGHT = { min: 80, max: 900 }
/** Messages a second that a frame may send to the processor, and that it is sent from it. */
export const RELAY_LIMIT = 60

/** Run in the frame before its page. */
const PRELUDE = `(() => {
  const real = window.parent
  const fake = new MessageChannel().port1
  fake.postMessage = (message) => real.postMessage(message, '*')
  Object.defineProperty(window, 'parent', { get: () => fake, configurable: true })
  addEventListener('message', (event) => {
    if (event.source !== real) return
    event.stopImmediatePropagation()
    dispatchEvent(new MessageEvent('message', { data: event.data, origin: 'https://jig.host', source: fake }))
  }, true)
})()`

/** The page, with what runs before it first. */
export function withPrelude(html: string, theme?: JigTheme): string {
  const script = `<script>${PRELUDE}</script>`
  // after the styles of the page, so that the variables it names its colours by are the ones that are given
  if (theme)
    html = html.includes('</body>')
      ? html.replace('</body>', `${editorSheet(theme)}</body>`)
      : html + editorSheet(theme)
  const head = /<head[^>]*>/i.exec(html)
  if (head)
    return (
      html.slice(0, head.index + head[0].length) + script + html.slice(head.index + head[0].length)
    )
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html)
  return doctype ? doctype[0] + script + html.slice(doctype[0].length) : script + html
}

/** The profile as an editor is given it: JSON-LD of what it draws from, and no more. */
export function jsonLdOf(profile: JigProfile) {
  const LV2 = 'http://lv2plug.in/ns/lv2core#'
  const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#'
  const RDFS = 'http://www.w3.org/2000/01/rdf-schema#'
  return {
    '@context': {
      label: `${RDFS}label`,
      comment: `${RDFS}comment`,
      port: { '@id': `${LV2}port`, '@container': '@set' },
      symbol: `${LV2}symbol`,
      name: `${LV2}name`,
      minimum: `${LV2}minimum`,
      maximum: `${LV2}maximum`,
      default: `${LV2}default`,
      unit: { '@id': 'http://lv2plug.in/ns/extensions/units#unit', '@type': '@id' },
      portProperty: { '@id': `${LV2}portProperty`, '@type': '@id', '@container': '@set' },
      scalePoint: { '@id': `${LV2}scalePoint`, '@container': '@set' },
      value: `${RDF}value`,
    },
    '@id': profile.iri,
    label: profile.label,
    comment: profile.comment ?? null,
    port: profile.ports.map((p: JigPort) => ({
      '@id': `${profile.iri}#${p.symbol}`,
      symbol: p.symbol,
      name: p.name,
      minimum: p.min,
      maximum: p.max,
      default: p.default,
      comment: p.comment,
      unit: p.unitIri,
      portProperty: p.properties,
      scalePoint: p.scalePoints,
    })),
  }
}

/** What an editor reaches of the node, which is all of it. */
export interface EditorHost {
  profile: JigProfile
  /** The value of each parameter now. */
  values(): Record<string, number>
  /** A request: the value that was applied, or undefined for what is not a parameter. */
  set(symbol: string, value: number): number | undefined
  /** To the processor, as it is. */
  toProcessor(payload: unknown): void
  /** What the processor sends of its own for the editor, until the returned function is called. */
  fromProcessor(listener: (payload: unknown) => void): () => void
}

export interface Editor {
  element: HTMLIFrameElement
  dispose(): void
}

/** A rate limit, by the second. */
const limited = (limit: number) => {
  let from = performance.now()
  let count = 0
  return () => {
    const now = performance.now()
    if (now - from >= 1000) [from, count] = [now, 0]
    return count++ < limit
  }
}

export function createEditor(html: string, host: EditorHost, theme?: JigTheme): Editor {
  const element = document.createElement('iframe')
  element.setAttribute('sandbox', 'allow-scripts')
  element.setAttribute('title', `${host.profile.label} editor`)
  element.setAttribute('referrerpolicy', 'no-referrer')
  element.style.cssText = `display:block;border:0;width:560px;max-width:100%;height:${FRAME_HEIGHT.min * 2}px;color-scheme:dark`
  element.srcdoc = withPrelude(html, theme)

  let ready = false
  const shown: Record<string, number> = {}
  const toFrame = (message: unknown) => element.contentWindow?.postMessage(message, '*')
  const takeIn = limited(RELAY_LIMIT)
  const takeOut = limited(RELAY_LIMIT)
  const stop = host.fromProcessor((payload) => {
    if (ready && takeOut()) toFrame({ type: 'plugin', payload })
  })
  // what changes elsewhere (the window of the app, a cable) is told as well
  const timer = setInterval(() => {
    if (!ready) return
    for (const [symbol, value] of Object.entries(host.values()))
      if (shown[symbol] !== value)
        toFrame({ type: 'parameter', symbol, value: (shown[symbol] = value) })
  }, 100)

  const onMessage = (event: MessageEvent) => {
    // by the window, as the origin of an opaque frame is no name
    if (event.source !== element.contentWindow) return
    const message = event.data
    if (!message || typeof message !== 'object') return
    switch (message.type) {
      case 'ready':
        ready = true
        Object.assign(shown, host.values())
        toFrame({
          type: 'init',
          profile: jsonLdOf(host.profile),
          parameters: { ...shown },
          capabilities: [],
        })
        return
      case 'parameter': {
        if (!ready || typeof message.symbol !== 'string' || !Number.isFinite(message.value)) return
        const applied = host.set(message.symbol, message.value)
        // what was applied, and not what was asked
        if (applied !== undefined)
          toFrame({
            type: 'parameter',
            symbol: message.symbol,
            value: (shown[message.symbol] = applied),
          })
        return
      }
      case 'resize': {
        const height = Number(message.height)
        if (Number.isFinite(height))
          element.style.height = `${Math.min(FRAME_HEIGHT.max, Math.max(FRAME_HEIGHT.min, Math.ceil(height)))}px`
        return
      }
      case 'plugin':
        if (ready && takeIn()) host.toProcessor(message.payload)
    }
  }
  window.addEventListener('message', onMessage)
  return {
    element,
    dispose() {
      clearInterval(timer)
      stop()
      window.removeEventListener('message', onMessage)
      element.remove()
    },
  }
}
