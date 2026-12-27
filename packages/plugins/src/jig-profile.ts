// The profile of a Jig (https://github.com/danja/jig-spec): a Turtle document that says what a plugin
// is made of and what its ports are. Only what the profiles of the plugins use is read: prefixes,
// IRIs, names with a prefix, strings, numbers, `true` and `false`, `a`, and the lists with `;` and
// `,`. A blank node or a collection is refused, as a profile is written without them.

const NS = {
  jig: 'http://purl.org/stuff/jigdaw/',
  trn: 'http://purl.org/stuff/transmissions/',
  lv2: 'http://lv2plug.in/ns/lv2core#',
  units: 'http://lv2plug.in/ns/extensions/units#',
  rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  doap: 'http://usefulinc.com/ns/doap#',
  pu: 'http://purl.org/stuff/plugin-universe/',
}
const RDF_TYPE = `${NS.rdf}type`

type Term = { iri: string } | string | number | boolean
type Triples = Map<string, Map<string, Term[]>>
interface Token {
  kind: 'iri' | 'string' | 'number' | 'name' | 'datatype' | 'directive' | 'punct' | 'word'
  value: string
}

const TOKEN = new RegExp(
  [
    String.raw`(#[^\n]*)`, // 1 comment
    String.raw`<([^>]*)>`, // 2 IRI
    String.raw`"((?:[^"\\]|\\.)*)"`, // 3 string
    String.raw`([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?![\w:])`, // 4 number
    String.raw`((?:[A-Za-z_][\w-]*)?:(?:[\w%-]|\.(?=[\w%-]))*)`, // 5 name with a prefix
    String.raw`(\^\^)`, // 6 datatype of a literal
    String.raw`(@[A-Za-z][\w-]*)`, // 7 directive, or the language of a literal
    String.raw`([;,.\[\]()])`, // 8
    String.raw`([A-Za-z_]\w*)`, // 9 a, true, false
  ].join('|'),
  'y',
)

/** The statements of a document, as the objects of each predicate of each subject. */
// eslint-disable-next-line complexity -- a reader takes one thing after another, and every branch is a kind of thing that it reads: all are tested (tests/turtle.test.ts)
export function readTurtle(text: string, retrieved: string): { triples: Triples; base: string } {
  const tokens: Token[] = []
  TOKEN.lastIndex = 0
  for (;;) {
    const skip = /\s*/y
    skip.lastIndex = TOKEN.lastIndex
    skip.exec(text)
    TOKEN.lastIndex = skip.lastIndex
    if (TOKEN.lastIndex >= text.length) break
    const at = TOKEN.lastIndex
    const m = TOKEN.exec(text)
    if (!m)
      throw new Error(
        `the profile is not Turtle that is read here, near "${text.slice(at, at + 30)}"`,
      )
    if (m[1] !== undefined) continue
    if (m[2] !== undefined) tokens.push({ kind: 'iri', value: m[2] })
    else if (m[3] !== undefined)
      tokens.push({
        kind: 'string',
        value: m[3].replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c)),
      })
    else if (m[4] !== undefined) tokens.push({ kind: 'number', value: m[4] })
    else if (m[5] !== undefined) tokens.push({ kind: 'name', value: m[5] })
    else if (m[6] !== undefined) tokens.push({ kind: 'datatype', value: m[6] })
    else if (m[7] !== undefined) tokens.push({ kind: 'directive', value: m[7] })
    else if (m[8] !== undefined) {
      if ('[]()'.includes(m[8]))
        throw new Error('the profile has a blank node or a list, which is not read here')
      tokens.push({ kind: 'punct', value: m[8] })
    } else tokens.push({ kind: 'word', value: m[9]! })
  }

  const prefixes = new Map<string, string>()
  let base = retrieved
  const triples: Triples = new Map()

  const iriOf = (token: Token | undefined): string => {
    if (token?.kind === 'iri') return new URL(token.value, base).href
    if (token?.kind === 'name') {
      const i = token.value.indexOf(':')
      const prefix = prefixes.get(token.value.slice(0, i))
      if (prefix === undefined) throw new Error(`the prefix of ${token.value} is not declared`)
      return prefix + token.value.slice(i + 1)
    }
    if (token?.kind === 'word' && token.value === 'a') return RDF_TYPE
    throw new Error(`"${token?.value ?? 'the end'}" is no name`)
  }

  let i = 0
  const next = () => tokens[i++]
  const peek = () => tokens[i]
  while (i < tokens.length) {
    const first = next()!
    if (first.kind === 'directive') {
      if (first.value === '@prefix') {
        const name = next()!.value
        prefixes.set(name.slice(0, -1), new URL(next()!.value, base).href)
      } else if (first.value === '@base') base = new URL(next()!.value, base).href
      else throw new Error(`the directive ${first.value} is not known`)
      if (next()?.value !== '.') throw new Error('a directive does not end with a .')
      continue
    }
    const subject = iriOf(first)
    const predicates = triples.get(subject) ?? new Map<string, Term[]>()
    triples.set(subject, predicates)
    for (;;) {
      const predicate = iriOf(next())
      for (;;) {
        const object = next()
        if (!object) throw new Error('the profile ends in the middle of a statement')
        let term: Term
        if (object.kind === 'string') {
          term = object.value
          if (peek()?.kind === 'datatype') {
            next()
            next()
          } else if (peek()?.kind === 'directive') next()
        } else if (object.kind === 'number') term = Number(object.value)
        else if (object.kind === 'word' && (object.value === 'true' || object.value === 'false'))
          term = object.value === 'true'
        else term = { iri: iriOf(object) }
        predicates.set(predicate, [...(predicates.get(predicate) ?? []), term])
        if (peek()?.value === ',') {
          next()
          continue
        }
        break
      }
      const end = next()
      if (end?.value === ';') {
        // a `;` before the `.` ends the statement as well
        if (peek()?.value === '.') {
          next()
          break
        }
        continue
      }
      if (end?.value === '.') break
      throw new Error(`expected ; or . and found "${end?.value}"`)
    }
  }
  return { triples, base }
}

export interface JigPort {
  symbol: string
  name: string
  default: number
  min: number
  max: number
  index: number
  type: 'float' | 'int' | 'boolean' | 'choice'
  choices?: string[]
  units?: string
  comment?: string
  /** The IRI of the unit, the port properties and the named values, as an editor is given them. */
  unitIri?: string
  properties: string[]
  scalePoints: { label: string; value: number }[]
}

export interface JigResource {
  /** Absolute, against the base of the profile. */
  location: string
  integrity: string
}

export interface JigProfile {
  /** The canonical IRI, the base of the profile. */
  iri: string
  label: string
  comment?: string
  requires: string[]
  audioInputs: number
  audioOutputs: number
  outputChannels: number
  renderQuantum: number
  module?: JigResource
  processor: JigResource & { registeredName: string }
  assets: (JigResource & { key: string })[]
  /** The editor of the plugin: a page, for a sandboxed frame. */
  ui?: JigResource
  /** The skin: Turtle (an SVG skin) or HTML. */
  skin?: JigResource & { mediaType: string }
  /** `jig:stateless`: nothing but the parameters, so the processor is not asked for a state. */
  stateless: boolean
  /** What the profile says about the plugin, for people: who made it, which version, what it is for. */
  about: JigAbout
  ports: JigPort[]
}

export interface JigAbout {
  vendor?: string
  version?: string
  developer?: string
  licence?: string
  /** Of what it is, as the last word of each IRI says it: `MidiGenerator`, `AudioEffect`, `Instrument`. */
  roles: string[]
  accepts: string[]
  produces: string[]
  cautions: string[]
  latencyFrames: number
}

const UNITS: Record<string, string> = {
  hz: 'Hz',
  khz: 'kHz',
  ms: 'ms',
  s: 's',
  db: 'dB',
  pc: '%',
  semitone: 'semitones',
  bpm: 'bpm',
  cent: 'cents',
}

/** What the profile of a plugin says, read from the Turtle that was fetched from `retrieved`. */
export function readProfile(text: string, retrieved: string): JigProfile {
  const { triples, base } = readTurtle(text, retrieved)
  const get = (s: string, p: string) => triples.get(s)?.get(p) ?? []
  const str = (s: string, p: string) =>
    get(s, p).find((t) => typeof t === 'string') as string | undefined
  const num = (s: string, p: string, otherwise: number) =>
    (get(s, p).find((t) => typeof t === 'number') as number | undefined) ?? otherwise
  const iris = (s: string, p: string) =>
    get(s, p).flatMap((t) => (typeof t === 'object' ? [t.iri] : []))
  const J = (name: string) => NS.jig + name

  if (!iris(base, RDF_TYPE).includes(J('WebPlugin')))
    throw new Error('the document is no Jig profile: its base is no jig:WebPlugin')

  const resource = (iri: string | undefined, what: string): JigResource => {
    const location = iri ? iris(iri, J('location'))[0] : undefined
    const integrity = iri ? str(iri, J('integrity')) : undefined
    if (!location || !integrity)
      throw new Error(`the ${what} has no jig:location or no jig:integrity`)
    return { location, integrity }
  }
  const processorIri = iris(base, J('processor'))[0]
  const moduleIri = iris(base, J('module'))[0]
  const registeredName = processorIri ? str(processorIri, J('registeredName')) : undefined
  if (!processorIri || !registeredName)
    throw new Error('the profile has no processor with a jig:registeredName')

  const ports = iris(base, `${NS.lv2}port`).map((iri): JigPort => {
    const symbol = str(iri, `${NS.lv2}symbol`)
    if (!symbol) throw new Error(`the port ${iri} has no lv2:symbol`)
    const min = num(iri, `${NS.lv2}minimum`, 0)
    const max = num(iri, `${NS.lv2}maximum`, 1)
    const properties = new Set(iris(iri, `${NS.lv2}portProperty`).map((p) => p.split(/[#/]/).pop()))
    const points = iris(iri, `${NS.lv2}scalePoint`)
      .map((p) => ({
        label: str(p, `${NS.rdfs}label`),
        value: num(p, `${NS.rdf}value`, Number.NaN),
      }))
      .toSorted((a, b) => a.value - b.value)
    // a choice is named by its place, so a list that does not run from the minimum is a number
    const named =
      points.length > 1 && points.every((p, k) => p.label !== undefined && p.value === min + k)
    const unitIri = iris(iri, `${NS.units}unit`)[0]
    const unit = unitIri?.split(/[#/]/).pop()
    const comment = str(iri, `${NS.rdfs}comment`)
    return {
      symbol,
      name: str(iri, `${NS.lv2}name`) ?? symbol,
      default: num(iri, `${NS.lv2}default`, min),
      min,
      max,
      index: num(iri, J('paramIndex'), 0),
      type: named
        ? 'choice'
        : properties.has('toggled')
          ? 'boolean'
          : properties.has('integer')
            ? 'int'
            : 'float',
      ...(named ? { choices: points.map((p) => p.label!) } : {}),
      ...(unit ? { units: UNITS[unit] ?? unit, unitIri } : {}),
      ...(comment ? { comment } : {}),
      properties: iris(iri, `${NS.lv2}portProperty`),
      scalePoints: points
        .filter((p) => p.label !== undefined && Number.isFinite(p.value))
        .map((p) => ({ label: p.label!, value: p.value })),
    }
  })
  ports.sort((a, b) => a.index - b.index) // in place: it is ours

  const comment = str(base, `${NS.rdfs}comment`)
  const uiIri = iris(base, J('ui'))[0]
  const skinIri = iris(base, J('skin'))[0]
  return {
    iri: base,
    label: str(base, `${NS.rdfs}label`) ?? base,
    ...(comment ? { comment } : {}),
    requires: iris(base, `${NS.trn}requires`),
    stateless: get(base, J('stateless')).includes(true),
    about: {
      ...(str(base, `${NS.trn}vendor`) ? { vendor: str(base, `${NS.trn}vendor`) } : {}),
      ...(str(base, `${NS.doap}revision`) ? { version: str(base, `${NS.doap}revision`) } : {}),
      ...(iris(base, `${NS.doap}developer`)[0]
        ? { developer: iris(base, `${NS.doap}developer`)[0] }
        : {}),
      ...(str(base, `${NS.pu}licenceId`) ? { licence: str(base, `${NS.pu}licenceId`) } : {}),
      roles: iris(base, `${NS.trn}role`).map((i) => i.split(/[#/]/).pop()!),
      accepts: iris(base, `${NS.trn}accepts`).map((i) => i.split(/[#/]/).pop()!),
      produces: iris(base, `${NS.trn}produces`).map((i) => i.split(/[#/]/).pop()!),
      cautions: get(base, `${NS.trn}caution`).filter((t): t is string => typeof t === 'string'),
      latencyFrames: num(base, J('latencyFrames'), 0),
    },
    audioInputs: num(base, J('audioInputs'), 1),
    audioOutputs: num(base, J('audioOutputs'), 1),
    outputChannels: num(base, J('outputChannels'), 2),
    renderQuantum: num(base, J('renderQuantum'), 128),
    ...(moduleIri ? { module: resource(moduleIri, 'module') } : {}),
    processor: { ...resource(processorIri, 'processor'), registeredName },
    // keyed by the fragment of its own IRI, as the processor has it
    assets: iris(base, J('asset')).map((iri) => ({
      ...resource(iri, `asset ${iri}`),
      key: iri.split('#').pop()!,
    })),
    ...(uiIri ? { ui: resource(uiIri, 'jig:ui') } : {}),
    ...(skinIri
      ? {
          skin: { ...resource(skinIri, 'jig:skin'), mediaType: str(skinIri, J('mediaType')) ?? '' },
        }
      : {}),
    ports,
  }
}

export const MIDI_EVENTS = `${NS.jig}MidiEvents`
export const MIDI_OUT = `${NS.jig}MidiOut`
/** What this host gives of the capabilities of the contract: notes in and out, and the tempo. */
export const CAPABILITIES = [MIDI_EVENTS, MIDI_OUT, `${NS.trn}HostTransport`]
