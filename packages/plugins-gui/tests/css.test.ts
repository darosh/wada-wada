import { describe, expect, test } from 'vite-plus/test'
import { CSS_LIMITS, checkCss } from '../src/jig-skin-css.ts'

const skin = (rules: string) => `@layer skin{${rules}}`
const refused = (css: string, part: string) => {
  const { css: out, problems } = checkCss(css, 'p-')
  expect(out).toBe('')
  expect(problems.join('\n')).toContain(part)
}

describe('checkCss', () => {
  test('keeps the rules of the skin layer, with ids made the skin’s own', () => {
    const { css, problems } = checkCss(
      skin('/* a */ #knob, .a > span:hover{color:#fff;display:flex}'),
      'p-',
    )
    expect(problems).toEqual([])
    expect(css).toBe('@layer skin{#p-knob,.a > span:hover{color:#fff;display:flex}}')
  })

  test('keeps media and container conditions on width and height inside the layer', () => {
    const { css, problems } = checkCss(
      skin(
        '@media (max-width: 300px){.a{width:10px}} @container (min-width: 1px) and (max-height: 9px){.b{height:1px}}',
      ),
      'p-',
    )
    expect(problems).toEqual([])
    expect(css).toContain('@media (max-width: 300px){.a{width:10px}}')
    expect(css).toContain('@container')
  })

  test('gives nothing for a sheet with no rules', () => {
    expect(checkCss('', 'p-')).toEqual({ css: '', problems: [] })
  })

  test('refuses a rule outside the layer', () => {
    refused('.a{color:red}', 'outside @layer skin')
  })

  test('refuses other layers, nested layers and other at-rules', () => {
    refused('@layer other{.a{color:red}}', 'not the one skin layer')
    refused(skin('@layer skin{.a{color:red}}'), 'not the one skin layer')
    refused('@import x;', '@import is refused')
    refused('@font-face{}', '@font-face is refused')
    refused(skin('@supports (a:b){.a{color:red}}'), '@supports is refused')
    refused('@media (min-width: 1px){.a{color:red}}', 'outside @layer skin')
    refused(skin('@media screen{.a{color:red}}'), 'only width and height')
  })

  test('refuses unbalanced braces', () => {
    refused('}', 'unmatched closing brace')
    refused('@layer skin{.a{color:red}', 'unclosed brace')
  })

  test('refuses properties and values that are not on the lists', () => {
    refused(skin('.a{--x:1}'), 'custom property')
    refused(skin('.a{cursor:pointer}'), 'property cursor is not allowed')
    refused(skin('.a{border-image:none}'), 'border-image')
    refused(skin('.a{color:red !important}'), 'a character a value may not hold')
    refused(skin('.a{width:url(x)}'), 'refused function')
    refused(skin('.a{width:calc(var(x))}'), 'refused function')
    refused(skin('.a{display:none}'), 'display none')
    refused(skin('.a{position:fixed}'), 'position fixed')
    refused(skin('.a{z-index:11}'), 'z-index 11')
    refused(skin('.a{container-type:size}'), 'container-type size')
    refused(skin('.a{font-family:Comic}'), 'not a generic family')
    refused(skin('.a{box-shadow:0px 0px 40px red}'), 'blur 40px')
    refused(skin('.a{color}'), 'no colon')
  })

  test('keeps what is inside the limits of a value', () => {
    const { problems } = checkCss(
      skin(
        '.a{z-index:10;container-type:inline-size;font-family:serif, monospace;box-shadow:0px 0px 8px red}',
      ),
      'p-',
    )
    expect(problems).toEqual([])
  })

  test('refuses selectors that are not on the lists', () => {
    refused(skin('.a:active{color:red}'), ':active is not allowed')
    refused(skin('a::before{color:red}'), 'pseudo-element')
    refused(skin('.a$b{color:red}'), 'a character a selector may not hold')
    refused(skin('.a .b .c .d .e{color:red}'), 'more than four')
    refused(skin('script{color:red}'), 'not an allowed selector')
    refused(skin('.a{color:red} img{color:red}'), 'img is not an allowed selector')
  })

  test('refuses a sheet that is too big or has too many rules', () => {
    refused('a'.repeat(CSS_LIMITS.bytes + 1), 'over the')
    const many = Array.from({ length: CSS_LIMITS.rules + 1 }, (_, i) => `.c${i}{width:1px}`).join(
      '',
    )
    refused(skin(many), 'rules, over the')
  })
})
