import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isListable, scanElements } from '../scanner'

function rect(width: number, height: number): DOMRect {
  return {
    x: 0, y: 0, top: 0, left: 0, right: width, bottom: height,
    width, height, toJSON: () => ({}),
  } as DOMRect
}

beforeEach(() => {
  document.body.innerHTML = ''
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(rect(120, 24))
})

describe('scanElements', () => {
  it('finds native controls in document order and excludes push buttons and hidden inputs', () => {
    document.body.innerHTML = `
      <input id="a" type="text">
      <input id="h" type="hidden">
      <input id="s" type="submit">
      <input id="b" type="button">
      <input id="r" type="reset">
      <input id="img" type="image" alt="i">
      <select id="sel"></select>
      <textarea id="ta"></textarea>
    `
    const ids = scanElements().map((f) => f.element.id)
    expect(ids).toEqual(['a', 'sel', 'ta'])
  })

  it('flags disabled, readOnly and required but keeps them in the raw scan; isListable filters disabled', () => {
    document.body.innerHTML = `
      <input id="ok">
      <input id="dis" disabled>
      <input id="ro" readonly>
      <input id="req" required>
      <div id="custom" role="textbox" aria-readonly="true" aria-required="true" aria-disabled="true"></div>
    `
    const fields = scanElements()
    const byId = new Map(fields.map((f) => [f.element.id || f.element.getAttribute('role'), f]))
    expect(byId.get('dis')?.disabled).toBe(true)
    expect(byId.get('ro')?.readOnly).toBe(true)
    expect(byId.get('req')?.required).toBe(true)
    expect(byId.get('custom')?.kind).toBe('custom')
    expect(byId.get('custom')?.readOnly).toBe(true)
    expect(fields.filter(isListable).map((f) => f.element.id)).toEqual(['ok', 'ro', 'req'])
  })

  it('excludes display:none, aria-hidden, hidden attribute, inert and aria-disabled visibility subtrees', () => {
    document.body.innerHTML = `
      <div style="display:none"><input id="dn"></div>
      <div aria-hidden="true"><input id="ah"></div>
      <div inert><input id="in"></div>
      <input id="h" hidden>
      <input id="vis">
    `
    const fields = scanElements()
    expect(fields.find((f) => f.element.id === 'vis')?.visible).toBe(true)
    for (const id of ['dn', 'ah', 'in', 'h']) {
      expect(fields.find((f) => f.element.id === id)?.visible, id).toBe(false)
    }
  })

  it('keeps a styled-hidden checkbox when its label is visible and uses the label as visual target', () => {
    document.body.innerHTML = `
      <label id="lab" for="cb">Accept terms
        <input id="cb" type="checkbox" style="opacity:0;position:absolute;width:1px;height:1px">
      </label>
    `
    const field = scanElements().find((f) => f.element.id === 'cb')
    expect(field?.visible).toBe(true)
    expect(field?.visualTarget.id).toBe('lab')
    expect(isListable(field!)).toBe(true)
  })

  it('deduplicates a custom combobox wrapping a native input and custom controls inside native controls', () => {
    document.body.innerHTML = `
      <div role="combobox"><input id="real" type="text"><div role="textbox" id="inner"></div></div>
      <div role="combobox" id="outer-custom"><div role="textbox" id="nested-custom"></div></div>
      <input type="text" id="outer-native">
    `
    const ids = scanElements().map((f) => f.element.id || f.element.getAttribute('role'))
    expect(ids).toEqual(['real', 'outer-custom', 'outer-native'])
  })

  it('finds inputs inside open shadow roots and does not expose their values', () => {
    document.body.innerHTML = '<div id="host"></div>'
    const host = document.getElementById('host')!
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = '<input id="shadowed" type="password" value="otp-123456">'
    const field = scanElements().find((f) => f.element.id === 'shadowed')
    expect(field).toBeDefined()
    expect(field?.element.tagName).toBe('INPUT')
    expect(field?.element.getAttribute('type')).toBe('password')
    expect(Object.keys(field!)).not.toContain('value')
  })

  it('preserves document order across nested roots', () => {
    document.body.innerHTML = '<input id="one"><div id="host"></div><input id="three">'
    document.getElementById('host')!.attachShadow({ mode: 'open' }).innerHTML = '<input id="two">'
    expect(scanElements().map((f) => f.element.id)).toEqual(['one', 'two', 'three'])
  })

  it('detects a headless dropdown trigger without duplicating its hidden native select', () => {
    document.body.innerHTML = `
      <div class="field">
        <span id="state-label">State</span>
        <button id="state-trigger" aria-haspopup="listbox" aria-labelledby="state-label">Karnataka</button>
        <select id="state" style="display:none"><option value="">Select...</option><option value="ka">Karnataka</option></select>
      </div>`
    const listable = scanElements().filter(isListable)
    expect(listable.map((field) => field.element.id)).toEqual(['state-trigger'])
    expect(listable[0]?.kind).toBe('custom')
  })

  it('keeps a hidden native select that has a visible label but no custom trigger', () => {
    document.body.innerHTML = `
      <label for="hidden-select">District</label>
      <select id="hidden-select" style="display:none"><option value="">Select...</option><option value="d">District D</option></select>`
    const field = scanElements().find((entry) => entry.element.id === 'hidden-select')
    expect(field?.visible).toBe(true)
    expect(field?.visualTarget.tagName).toBe('LABEL')
  })

  it('detects a hidden file input revealed by a visible upload button', () => {
    document.body.innerHTML = `
      <div class="field">
        <label for="doc">Supporting document</label>
        <button id="upload" type="button">Upload file</button>
        <input id="doc" type="file" style="display:none">
      </div>`
    const field = scanElements().find((entry) => entry.element.id === 'doc')
    expect(field?.visible).toBe(true)
    expect(field?.visualTarget.id).toBe('upload')
  })

  it('does not surface a hidden select inside a hidden tab panel', () => {
    document.body.innerHTML = `
      <div style="display:none">
        <label for="tab-select">Hidden tab select</label>
        <select id="tab-select" style="display:none"><option value="a">A</option></select>
      </div>`
    const field = scanElements().find((entry) => entry.element.id === 'tab-select')
    expect(field?.visible).toBe(false)
  })

  it('detects a React-select combobox input with aria-haspopup="true" and aria-readonly', () => {
    document.body.innerHTML = `
      <div class="form-group">
        <label id="tax-label" for="tax-payer">Tax payer</label>
        <div class="uniform-input1__control">
          <div class="uniform-input1__value-container">
            <div class="uniform-input1__single-value css-1dimb5e-singleValue">Select</div>
            <div class="uniform-input1__input-container">
              <input id="tax-payer" tabindex="0" inputmode="none" aria-autocomplete="list"
                aria-expanded="false" aria-haspopup="true" aria-invalid="false" aria-required="true"
                role="combobox" aria-activedescendant="" aria-readonly="true"
                class="css-1hac4vs-dummyInput" value="" style="opacity:0">
            </div>
          </div>
        </div>
      </div>`
    const field = scanElements().find((entry) => entry.element.id === 'tax-payer')
    expect(field?.visible).toBe(true)
    expect(field?.readOnly).toBe(false)
    expect(field?.required).toBe(true)
    expect(field?.visualTarget).not.toBe(field?.element)
  })
})
