import { describe, expect, test } from 'vite-plus/test'
import { aboutRows, formatValue, spokenValue, unitIriOf, widgetOf } from '../src/jig-text.ts'
import { LV2, U, bypass, cutoff, gain, mode, port, profile } from './fixtures.ts'

describe('values', () => {
  test('are written with their unit, and with decimals for a narrow range', () => {
    expect(formatValue(gain, -18)).toBe('-18 dB')
    expect(formatValue(port('x', { unitIri: `${U}pc` }), 0.25)).toBe('0.25 %')
    expect(formatValue(cutoff, 440)).toBe('440 Hz')
  })
  test('are spoken with the name of the unit', () => {
    expect(spokenValue(gain, -18)).toBe('-18 decibels')
    expect(spokenValue(cutoff, 440)).toBe('440 hertz')
  })
  test('are bare when the unit is not known, and named when they have a name', () => {
    expect(formatValue(port('x', { unitIri: 'urn:other' }), 0.5)).toBe('0.50')
    expect(formatValue(mode, 1)).toBe('Mid')
    expect(spokenValue(mode, 2)).toBe('High')
  })
})

describe('unitIriOf', () => {
  test('finds the unit by its written name, in any case', () => {
    expect(unitIriOf('dB')).toBe(`${U}db`)
    expect(unitIriOf(' HZ ')).toBe(`${U}hz`)
  })
  test('has none for a unit that is not known, or none given', () => {
    expect(unitIriOf('furlong')).toBeUndefined()
    expect(unitIriOf(undefined)).toBeUndefined()
  })
})

describe('widgetOf', () => {
  test('is a switch for a toggle and for an enumeration of two', () => {
    expect(widgetOf(bypass)).toBe('switch')
    const two = port('t', {
      properties: [`${LV2}enumeration`],
      scalePoints: [
        { label: 'a', value: 0 },
        { label: 'b', value: 1 },
      ],
    })
    expect(widgetOf(two)).toBe('switch')
  })
  test('is a selector for an enumeration of more, and a dial for the rest', () => {
    expect(widgetOf(mode)).toBe('selector')
    expect(widgetOf(gain)).toBe('dial')
  })
})

describe('aboutRows', () => {
  test('leaves out what the profile does not say', () => {
    const rows = aboutRows(profile({ ports: [gain] }))
    const names = rows.map(([name]) => name)
    expect(names).toEqual([
      'Name',
      'Format',
      'Audio in',
      'Audio out',
      'Parameters',
      'State',
      'Address',
    ])
    expect(Object.fromEntries(rows)).toMatchObject({
      Name: 'Echo',
      Parameters: '1',
      State: 'none, only the parameters',
    })
  })
  test('tells all of it', () => {
    const rows = Object.fromEntries(
      aboutRows(
        profile({
          comment: 'An echo.',
          stateless: false,
          requires: ['http://purl.org/stuff/jigdaw/MidiEvents', 'urn:x#Clock'],
          about: {
            version: '1.2',
            vendor: 'V',
            developer: 'D',
            licence: 'MIT',
            roles: ['AudioEffect', 'Delay'],
            accepts: ['Audio'],
            produces: ['Audio'],
            cautions: ['Loud.', 'Very.'],
            latencyFrames: 64,
          },
        }),
      ),
    )
    expect(rows).toMatchObject({
      About: 'An echo.',
      Version: '1.2',
      Vendor: 'V',
      Developer: 'D',
      Licence: 'MIT',
      Roles: 'AudioEffect, Delay',
      Takes: 'Audio',
      Makes: 'Audio',
      Latency: '64 frames',
      Needs: 'MidiEvents, Clock',
      State: 'kept by the plugin',
      Cautions: 'Loud. Very.',
    })
  })
})
