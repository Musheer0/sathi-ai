import { beforeEach, describe, expect, it } from 'vitest'
import {
  LABEL_PRIORITY,
  computeLabelMeta,
  findNearbyText,
  getDescription,
  getLabelText,
  getOptions,
  humanizeName,
} from '../labels'
import type { LabelSource } from '@shared/types'

function element<T extends Element = Element>(selector: string): T {
  const found = document.querySelector<T>(selector)
  if (!found) throw new Error(`missing ${selector}`)
  return found
}

beforeEach(() => {
  document.body.innerHTML = ''
})

describe('LABEL_PRIORITY', () => {
  it('lists all eight sources in the spec order', () => {
    expect([...LABEL_PRIORITY]).toEqual([
      'label-for', 'label-wrap', 'aria-labelledby', 'aria-label',
      'placeholder', 'name', 'nearby', 'none',
    ])
  })
})

describe('computeLabelMeta resolution order', () => {
  it('uses label-for and prefers it over a wrapping label', () => {
    document.body.innerHTML = `
      <label for="a">Explicit label</label>
      <label>Wrapping label <input id="a"></label>`
    const meta = computeLabelMeta(element('#a'), 1)
    expect(meta.label).toBe('Explicit label')
    expect(meta.labelSource).toBe('label-for')
  })

  it.each<[LabelSource, string, string]>([
    ['label-wrap', '<label>Wrapped <input id="x"></label>', '#x'],
    ['aria-labelledby', '<span id="lbl">Referenced</span><input id="x" aria-labelledby="lbl">', '#x'],
    ['aria-label', '<input id="x" aria-label="Spoken label">', '#x'],
    ['placeholder', '<input id="x" placeholder="Type here">', '#x'],
    ['name', '<input id="x" name="first_name">', '#x'],
  ])('resolves %s', (source, html, selector) => {
    document.body.innerHTML = html
    const meta = computeLabelMeta(element(selector), 1)
    expect(meta.labelSource).toBe(source)
    expect(meta.label.length).toBeGreaterThan(0)
  })

  it('joins multiple aria-labelledby ids in the given order', () => {
    document.body.innerHTML = `
      <span id="second">Second</span><span id="first">First</span>
      <input id="x" aria-labelledby="second first">`
    const meta = computeLabelMeta(element('#x'), 1)
    expect(meta.label).toBe('Second First')
    expect(meta.labelSource).toBe('aria-labelledby')
  })

  it('resolves aria-labelledby inside an open shadow root via getRootNode', () => {
    document.body.innerHTML = '<div id="host"></div>'
    const root = element('#host').attachShadow({ mode: 'open' })
    root.innerHTML = '<span id="inside">Shadow label</span><input id="x" aria-labelledby="inside">'
    const input = root.querySelector('#x')!
    const meta = computeLabelMeta(input, 1)
    expect(meta.label).toBe('Shadow label')
    expect(meta.labelSource).toBe('aria-labelledby')
  })

  it('uses nearby text as a low-confidence inferred label', () => {
    document.body.innerHTML = '<div><span>Email address</span><input id="x"></div>'
    const meta = computeLabelMeta(element('#x'), 1)
    expect(meta.label).toBe('Email address')
    expect(meta.labelSource).toBe('nearby')
    expect(meta.labelConfidence).toBe('low')
  })

  it('never returns an empty label or a selector', () => {
    document.body.innerHTML = '<input id="lonely" class="form-control">'
    const meta = computeLabelMeta(element('#lonely'), 3)
    expect(meta.label).toBe('Text field 3')
    expect(meta.labelSource).toBe('none')
    expect(meta.label).not.toContain('#')
  })
})

describe('text extraction', () => {
  it('preserves Kannada and strips a required asterisk into a hint', () => {
    document.body.innerHTML = '<label for="k">ಹೆಸರು *</label><input id="k">'
    const meta = computeLabelMeta(element('#k'), 1)
    expect(meta.label).toBe('ಹೆಸರು')
    expect(meta.requiredHint).toBe(true)
  })

  it('strips leading and trailing (required)/(optional) markers', () => {
    expect(getLabelText(document.createRange().createContextualFragment('<label>(Required) Name</label>').firstChild!)).toBe('Name')
    document.body.innerHTML = '<label for="o">Phone (optional)</label><input id="o">'
    const meta = computeLabelMeta(element('#o'), 1)
    expect(meta.label).toBe('Phone')
    expect(meta.optionalHint).toBe(true)
  })

  it('never includes nested control text or option labels', () => {
    document.body.innerHTML = `
      <label for="s">Choose one <select><option selected>SECRET OPTION TEXT</option></select></label>
      <select id="s"></select>`
    expect(getLabelText(element('label'))).toBe('Choose one')
  })

  it('caps long labels at 120 characters with an ellipsis', () => {
    const text = getLabelText(document.createRange().createContextualFragment(`<label>${'ದ'.repeat(200)}</label>`).firstChild!)
    expect(text.length).toBe(120)
    expect(text.endsWith('…')).toBe(true)
  })
})

describe('humanizeName', () => {
  it.each([
    ['first_name', 'First name'],
    ['dateOfBirth', 'Date of birth'],
    ['applicant[address][line1]', 'Address line 1'],
    ['applicant[dob]', 'Dob'],
    ['applicant.address-line-1', 'Applicant address line 1'],
  ])('%s -> %s', (input, expected) => {
    expect(humanizeName(input)).toBe(expected)
  })
})

describe('nearby and table layouts', () => {
  it('reads the preceding th for a table-cell control', () => {
    document.body.innerHTML = `
      <table><tbody><tr><th>Applicant name</th><td><input id="x"></td></tr></tbody></table>`
    expect(findNearbyText(element('#x'))).toEqual({ text: 'Applicant name', confidence: 'low' })
    expect(computeLabelMeta(element('#x'), 1).label).toBe('Applicant name')
  })

  it('reads a dt for a dd control', () => {
    document.body.innerHTML = '<dl><dt>Father name</dt><dd><input id="x"></dd></dl>'
    expect(findNearbyText(element('#x'))?.text).toBe('Father name')
  })

  it('does not treat a page heading as nearby field text', () => {
    document.body.innerHTML = '<div><h1>Page heading</h1><input id="x"></div>'
    expect(findNearbyText(element('#x'))).toBeNull()
    expect(computeLabelMeta(element('#x'), 5).label).toBe('Text field 5')
  })

  it('does not treat the document title as nearby field text', () => {
    document.head.innerHTML = '<title>Page title</title>'
    document.body.innerHTML = '<input id="x">'
    expect(findNearbyText(element('#x'))).toBeNull()
    expect(computeLabelMeta(element('#x'), 1).label).toBe('Text field 1')
  })

  it('skips text longer than 80 characters', () => {
    document.body.innerHTML = `<div><span>${'Instructions '.repeat(10)}</span><input id="x"></div>`
    expect(findNearbyText(element('#x'))).toBeNull()
  })
})

describe('description and options', () => {
  it('uses aria-describedby and an adjacent hint, never the placeholder', () => {
    document.body.innerHTML = `
      <span id="help">Shown as help text</span>
      <input id="ctrl" placeholder="Not a description" aria-describedby="help">
      <small class="help-text">Extra hint</small>`
    const description = getDescription(element('#ctrl'))
    expect(description).toContain('Shown as help text')
    expect(description).toContain('Extra hint')
    expect(description).not.toContain('Not a description')
  })

  it('returns option labels, flags a placeholder option and reports truncation', () => {
    document.body.innerHTML = `
      <select id="s">
        <option value="">Select...</option>
        <option value="ka">Kannada</option>
        <optgroup label="Other" disabled><option value="hi">Hindi</option></optgroup>
      </select>`
    const result = getOptions(element<HTMLSelectElement>('#s'))
    expect(result.options).toHaveLength(3)
    expect(result.options[0]?.isPlaceholder).toBe(true)
    expect(result.options[2]?.disabled).toBe(true)
    expect(result.optionsTruncated).toBe(0)
    expect(result.options[1]?.value).toBe('ka')
  })
})
