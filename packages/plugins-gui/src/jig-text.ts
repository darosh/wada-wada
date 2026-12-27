// How the value of a port is written, for the eye and for a screen reader. From the units of the
// profile (`units:hz` and the others); a unit that is not known leaves the bare number.
import type { JigPort, JigProfile } from '@wada-wada/plugins'

const U = 'http://lv2plug.in/ns/extensions/units#'
const UNIT_LABELS: Record<string, string> = {
  [`${U}hz`]: 'Hz',
  [`${U}ms`]: 'ms',
  [`${U}db`]: 'dB',
  [`${U}s`]: 's',
  [`${U}pc`]: '%',
  [`${U}semitone12TET`]: 'st',
  [`${U}cent`]: 'ct',
}
const SPOKEN_UNITS: Record<string, string> = {
  [`${U}hz`]: 'hertz',
  [`${U}ms`]: 'milliseconds',
  [`${U}db`]: 'decibels',
  [`${U}s`]: 'seconds',
  [`${U}pc`]: 'percent',
  [`${U}semitone12TET`]: 'semitones',
  [`${U}cent`]: 'cents',
}

/** The IRI of a unit that is written as `dB` or `Hz`, as a module that is not a Jig says it: none for a unit that is not known. */
export function unitIriOf(units: string | undefined): string | undefined {
  const wanted = units?.trim().toLowerCase()
  return Object.entries(UNIT_LABELS).find(([, label]) => label.toLowerCase() === wanted)?.[0]
}

const write = (port: JigPort, value: number, names: Record<string, string>) => {
  const unit = port.unitIri ? names[port.unitIri] : undefined
  const decimals = port.max - port.min > 20 ? 0 : 2
  return `${value.toFixed(decimals)}${unit ? ` ${unit}` : ''}`
}

/** `-18 dB`, or the name of the value when it has one. */
export function formatValue(port: JigPort, value: number): string {
  return port.scalePoints.find((p) => p.value === value)?.label ?? write(port, value, UNIT_LABELS)
}
/** `-18 decibels`. */
export function spokenValue(port: JigPort, value: number): string {
  return port.scalePoints.find((p) => p.value === value)?.label ?? write(port, value, SPOKEN_UNITS)
}

/** Where the shape of a port says that it belongs (contract section 5.3): never the other way round. */
export function widgetOf(port: JigPort): 'switch' | 'selector' | 'dial' {
  const LV2 = 'http://lv2plug.in/ns/lv2core#'
  const enumeration = port.properties.includes(`${LV2}enumeration`)
  if (port.properties.includes(`${LV2}toggled`) || (enumeration && port.scalePoints.length === 2))
    return 'switch'
  if (enumeration && port.scalePoints.length > 2) return 'selector'
  return 'dial'
}

const joined = (items: string[]) => items.join(', ')

/** What the profile says of a plugin, as the lines of a table: nothing is a line that is empty. */
export function aboutRows(profile: JigProfile): [string, string][] {
  const { about } = profile
  const list = joined
  const rows: [string, string | undefined][] = [
    ['Name', profile.label],
    ['About', profile.comment],
    ['Format', 'Jig'],
    ['Version', about.version],
    ['Vendor', about.vendor],
    ['Developer', about.developer],
    ['Licence', about.licence],
    ['Roles', list(about.roles)],
    ['Takes', list(about.accepts)],
    ['Makes', list(about.produces)],
    ['Audio in', String(profile.audioInputs)],
    ['Audio out', String(profile.audioOutputs)],
    ['Latency', about.latencyFrames ? `${about.latencyFrames} frames` : undefined],
    ['Needs', list(profile.requires.map((i) => i.split(/[#/]/).pop()!))],
    ['Parameters', String(profile.ports.length)],
    ['State', profile.stateless ? 'none, only the parameters' : 'kept by the plugin'],
    ['Cautions', about.cautions.join(' ')],
    ['Address', profile.iri],
  ]
  return rows.flatMap(([name, value]) => (value ? [[name, value] as [string, string]] : []))
}
