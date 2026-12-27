import { describe, expect, it } from 'vite-plus/test'
import { readTurtle } from '../src/jig-profile.ts'

const BASE = 'https://example.org/p/'
const EX = 'https://example.org/ns#'
const read = (text: string) => readTurtle(text, BASE)
const objects = (text: string, subject: string, predicate: string) =>
  read(text).triples.get(subject)?.get(predicate)

describe('what it reads', () => {
  it('prefixes, names, IRIs against the base, `a`, and a statement of several predicates and objects', () => {
    const { triples, base } = read(`
      @prefix ex: <${EX}> .
      @prefix : <${EX}other/> .
      <thing> a ex:Kind , :Other ;
        ex:name "A name" ;
        ex:count 3 , -2.5 , .5 , 1e3 .
    `)
    expect(base).toBe(BASE)
    const thing = triples.get(`${BASE}thing`)!
    expect(thing.get('http://www.w3.org/1999/02/22-rdf-syntax-ns#type')).toEqual([
      { iri: `${EX}Kind` },
      { iri: `${EX}other/Other` },
    ])
    expect(thing.get(`${EX}name`)).toEqual(['A name'])
    expect(thing.get(`${EX}count`)).toEqual([3, -2.5, 0.5, 1000])
  })

  it('the `@base` changes where relative IRIs are read from, and a statement of one subject adds to another of it', () => {
    const { triples, base } = read(`
      @prefix ex: <${EX}> .
      @base <https://other.example/x/> .
      <a> ex:p 1 .
      <a> ex:q 2 .
    `)
    expect(base).toBe('https://other.example/x/')
    expect([...triples.get('https://other.example/x/a')!.keys()]).toEqual([`${EX}p`, `${EX}q`])
  })

  it('strings: escapes, a datatype and a language tag are read and dropped, and true and false are booleans', () => {
    const text = `
      @prefix ex: <${EX}> .
      @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
      <s> ex:a "line\\none\\ttab \\"q\\" \\\\" ;
          ex:b "5"^^xsd:integer ;
          ex:c "hola"@es ;
          ex:d true , false ;
          ex:e <relative> .
    `
    expect(objects(text, `${BASE}s`, `${EX}a`)).toEqual(['line\none\ttab "q" \\'])
    expect(objects(text, `${BASE}s`, `${EX}b`)).toEqual(['5'])
    expect(objects(text, `${BASE}s`, `${EX}c`)).toEqual(['hola'])
    expect(objects(text, `${BASE}s`, `${EX}d`)).toEqual([true, false])
    expect(objects(text, `${BASE}s`, `${EX}e`)).toEqual([{ iri: `${BASE}relative` }])
  })

  it('comments are skipped, and a `;` before the `.` ends the statement as well', () => {
    const { triples } = read(`
      # a comment first
      @prefix ex: <${EX}> . # and one after
      <s> ex:a 1 ; # inside a statement
          .
      <t> ex:a 2 .
    `)
    expect(triples.get(`${BASE}s`)!.get(`${EX}a`)).toEqual([1])
    expect(triples.get(`${BASE}t`)!.get(`${EX}a`)).toEqual([2])
  })

  it('an empty document, and one that is only a comment, have no statements', () => {
    expect(read('').triples.size).toBe(0)
    expect(read('  # nothing\n').triples.size).toBe(0)
  })
})

const refused = (text: string, message: RegExp) => expect(() => read(text)).toThrow(message)

describe('what it refuses, and says why', () => {
  it('text that is not Turtle', () => {
    refused('@prefix ex: <x:> .\n<s> ex:a ~~~ .', /is not Turtle that is read here, near "~~~/)
  })
  it('a blank node or a list', () => {
    refused(`@prefix ex: <${EX}> .\n<s> ex:a [ ex:b 1 ] .`, /blank node or a list/)
    refused(`@prefix ex: <${EX}> .\n<s> ex:a ( 1 2 ) .`, /blank node or a list/)
  })
  it('a prefix that is not declared', () => {
    refused('<s> nope:a 1 .', /prefix of nope:a is not declared/)
  })
  it('something that is no name, and the end where a name should be', () => {
    refused(`@prefix ex: <${EX}> .\n<s> 5 1 .`, /"5" is no name/)
    refused(`@prefix ex: <${EX}> .\n<s>`, /"the end" is no name/)
  })
  it('a directive that is not known, or has no end', () => {
    refused('@lang en .', /the directive @lang is not known/)
    refused(`@prefix ex: <${EX}> <s>`, /does not end with a \./)
  })
  it('a statement that stops, or goes on with something that is not `;` or `.`', () => {
    refused(`@prefix ex: <${EX}> .\n<s> ex:a`, /ends in the middle of a statement/)
    refused(`@prefix ex: <${EX}> .\n<s> ex:a 1 ex:b 2 .`, /expected ; or \. and found "ex:b"/)
    refused(`@prefix ex: <${EX}> .\n<s> ex:a 1`, /expected ; or \. and found "undefined"/)
  })
})
