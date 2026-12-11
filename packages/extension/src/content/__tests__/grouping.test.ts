import { beforeEach, describe, expect, it, vi } from 'vitest'
import { groupFields } from '../grouping'
import { scanElements } from '../scanner'

beforeEach(() => {
  document.body.innerHTML = ''
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 20, width: 100, height: 20,
    toJSON: () => ({}),
  } as DOMRect)
})

function sections(html: string) {
  document.body.innerHTML = html
  return groupFields(scanElements())
}

describe('section resolution', () => {
  it('creates one section per fieldset legend in document order', () => {
    const result = sections(`
      <fieldset><legend>Personal</legend><input id="a" aria-label="Name"></fieldset>
      <fieldset><legend>Address</legend><input id="b" aria-label="City"></fieldset>`)
    expect(result.map((section) => section.title)).toEqual(['Personal', 'Address'])
    expect(result.map((section) => section.fields.length)).toEqual([1, 1])
  })

  it('uses the innermost legend and keeps the outer legend as parentTitle', () => {
    const result = sections(`
      <fieldset><legend>Address</legend>
        <fieldset><legend>Permanent</legend><input id="a" aria-label="Street"></fieldset>
      </fieldset>`)
    expect(result[0]?.title).toBe('Permanent')
    expect(result[0]?.parentTitle).toBe('Address')
  })

  it('uses h2 headings between field blocks inside a form', () => {
    const result = sections(`
      <form id="application">
        <h2>Personal details</h2><input id="a" aria-label="Name">
        <h2>Education</h2><input id="b" aria-label="School">
      </form>`)
    expect(result.map((section) => section.title)).toEqual(['Personal details', 'Education'])
  })

  it('does not leak a heading from a previous card into the next', () => {
    const result = sections(`
      <section><h2>Card one</h2><input id="a" aria-label="First"></section>
      <section><h2>Card two</h2><input id="b" aria-label="Second"></section>`)
    expect(result.map((section) => section.title)).toEqual(['Card one', 'Card two'])
    expect(result[0]?.fields[0]?.label).toBe('First')
    expect(result[1]?.fields[0]?.label).toBe('Second')
  })

  it('falls back to a numbered form title for a flat form', () => {
    const result = sections('<form><input id="a" aria-label="One"><input id="b" aria-label="Two"></form>')
    expect(result).toHaveLength(1)
    expect(result[0]?.title).toBe('Form 1')
    expect(result[0]?.fields).toHaveLength(2)
  })

  it('uses General for fields with no container at all', () => {
    const result = sections('<input id="a" aria-label="Loose field">')
    expect(result[0]?.title).toBe('General')
  })
})

describe('logical groups', () => {
  it('collapses three same-name radios into one group with three options', () => {
    const result = sections(`
      <fieldset><legend>Contact preference</legend>
        <label><input type="radio" name="contact" aria-label="Email"> Email</label>
        <label><input type="radio" name="contact" aria-label="Phone"> Phone</label>
        <label><input type="radio" name="contact" aria-label="Post" required> Post</label>
      </fieldset>`)
    const group = result[0]?.fields[0]
    expect(result[0]?.fields).toHaveLength(1)
    expect(group?.isGroup).toBe(true)
    expect(group?.type).toBe('radio')
    expect(group?.options?.map((option) => option.label)).toEqual(['Email', 'Phone', 'Post'])
    expect(group?.required).toBe(true)
    expect(group?.elements).toHaveLength(3)
  })

  it('groups checkboxes sharing a name inside a fieldset', () => {
    const result = sections(`
      <fieldset><legend>Documents</legend>
        <label><input type="checkbox" name="docs" aria-label="Passport"></label>
        <label><input type="checkbox" name="docs" aria-label="Visa"></label>
      </fieldset>`)
    expect(result[0]?.fields).toHaveLength(1)
    expect(result[0]?.fields[0]?.type).toBe('checkbox-group')
    expect(result[0]?.fields[0]?.isGroup).toBe(true)
  })

  it('keeps a lone checkbox standalone', () => {
    const result = sections('<form><input type="checkbox" aria-label="I agree"></form>')
    expect(result[0]?.fields[0]?.type).toBe('checkbox')
    expect(result[0]?.fields[0]?.isGroup).toBe(false)
  })

  it('groups custom radios by their radiogroup container', () => {
    const result = sections(`
      <div role="radiogroup" aria-label="Colour">
        <div role="radio" aria-label="Red"></div>
        <div role="radio" aria-label="Blue"></div>
      </div>`)
    expect(result[0]?.fields[0]?.isGroup).toBe(true)
    expect(result[0]?.fields[0]?.label).toBe('Colour')
    expect(result[0]?.fields[0]?.options).toHaveLength(2)
  })

  it('marks password and autocomplete-sensitive fields', () => {
    const result = sections(`
      <form>
        <input type="password" aria-label="Password">
        <input aria-label="OTP" autocomplete="one-time-code">
        <input aria-label="Card" autocomplete="cc-number">
        <input aria-label="Name">
      </form>`)
    expect(result[0]?.fields.map((field) => field.sensitive)).toEqual([true, true, true, false])
  })

  it('marks ID-number labels, sensitive identifiers and Indic OTP/password labels', () => {
    const result = sections(`
      <form>
        <input aria-label="Aadhaar Number">
        <input id="pan-number">
        <input aria-label="\u0C97\u0CC1\u0CAA\u0CCD\u0CA4\u0CAA\u0CA6">
        <input aria-label="आधार संख्या">
        <input autocomplete="cc-name" aria-label="Cardholder">
        <input aria-label="Application name">
      </form>`)
    expect(result[0]?.fields.map((field) => field.sensitive)).toEqual([
      true, true, true, true, true, false,
    ])
  })

  it('assigns deterministic section ids independent of array order', () => {
    const first = sections('<fieldset><legend>Stable</legend><input aria-label="A"></fieldset>')
    const second = sections('<fieldset><legend>Stable</legend><input aria-label="A"></fieldset>')
    expect(first[0]?.id).toBe(second[0]?.id)
    expect(first[0]?.id).toMatch(/^section-/)
  })
})
