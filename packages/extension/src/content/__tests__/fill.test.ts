import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PageSnapshot } from '@shared/types'
import { applyFill } from '../fill'
import { buildSnapshot } from '../references'

function rect(): DOMRect {
  return {
    x: 0, y: 0, top: 0, left: 0, right: 120, bottom: 24,
    width: 120, height: 24, toJSON: () => ({}),
  } as DOMRect
}

function refFor(snapshot: PageSnapshot, label: string): string {
  for (const section of snapshot.sections) {
    const field = section.fields.find((entry) => entry.label === label)
    if (field) return field.id
  }
  throw new Error(`No field labelled ${label}`)
}

beforeEach(() => {
  document.body.innerHTML = ''
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(rect())
})

describe('applyFill', () => {
  it('fills text, number, textarea and native select controls with input/change events', async () => {
    document.body.innerHTML = `
      <form>
        <label for="name">Full name</label><input id="name">
        <label for="amount">Amount</label><input id="amount" type="number">
        <label for="notes">Notes</label><textarea id="notes"></textarea>
        <label for="state">State</label>
        <select id="state"><option value="">Select...</option><option value="ka">Karnataka</option></select>
      </form>`
    const events: string[] = []
    for (const id of ['name', 'amount', 'notes', 'state']) {
      const element = document.getElementById(id)!
      element.addEventListener('input', () => events.push(`${id}:input`))
      element.addEventListener('change', () => events.push(`${id}:change`))
    }
    const snapshot = buildSnapshot(1)
    const result = await applyFill([
      { fieldId: refFor(snapshot, 'Full name'), answer: 'Asha' },
      { fieldId: refFor(snapshot, 'Amount'), answer: '1250' },
      { fieldId: refFor(snapshot, 'Notes'), answer: 'Monthly filing' },
      { fieldId: refFor(snapshot, 'State'), answer: 'Karnataka' },
    ])

    expect(result.skipped).toEqual([])
    expect(result.applied).toHaveLength(4)
    expect((document.getElementById('name') as HTMLInputElement).value).toBe('Asha')
    expect((document.getElementById('amount') as HTMLInputElement).value).toBe('1250')
    expect((document.getElementById('notes') as HTMLTextAreaElement).value).toBe('Monthly filing')
    expect((document.getElementById('state') as HTMLSelectElement).value).toBe('ka')
    expect(events).toEqual([
      'name:input', 'name:change',
      'amount:input', 'amount:change',
      'notes:input', 'notes:change',
      'state:input', 'state:change',
    ])
  })

  it('fills text-like native inputs such as url and search', async () => {
    document.body.innerHTML = `
      <form>
        <label for="site">Website</label><input id="site" type="url">
        <label for="query">Search term</label><input id="query" type="search">
      </form>`
    const snapshot = buildSnapshot(1)
    const result = await applyFill([
      { fieldId: refFor(snapshot, 'Website'), answer: 'https://example.gov.in/form' },
      { fieldId: refFor(snapshot, 'Search term'), answer: 'gst return' },
    ])
    expect(result.skipped).toEqual([])
    expect((document.getElementById('site') as HTMLInputElement).value).toBe('https://example.gov.in/form')
    expect((document.getElementById('query') as HTMLInputElement).value).toBe('gst return')
  })

  it('selects a radio by its visible label', async () => {
    document.body.innerHTML = `
      <form>
        <fieldset>
          <legend>Filing period</legend>
          <label><input type="radio" name="period" value="m"> Monthly</label>
          <label><input type="radio" name="period" value="q"> Quarterly</label>
        </fieldset>
      </form>`
    const snapshot = buildSnapshot(1)
    const result = await applyFill([{ fieldId: refFor(snapshot, 'Filing period'), answer: 'Quarterly' }])
    const radios = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    expect(result.applied).toHaveLength(1)
    expect(radios.map((radio) => radio.checked)).toEqual([false, true])
  })

  it('checks every approved checkbox-group label', async () => {
    document.body.innerHTML = `
      <form>
        <fieldset>
          <legend>Attachments</legend>
          <label><input type="checkbox" name="attach"> Invoice</label>
          <label><input type="checkbox" name="attach"> Receipt</label>
          <label><input type="checkbox" name="attach"> Cheque</label>
        </fieldset>
      </form>`
    const snapshot = buildSnapshot(1)
    const result = await applyFill([
      { fieldId: refFor(snapshot, 'Attachments'), answer: 'Invoice, Cheque' },
    ])
    const boxes = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
    expect(result.applied).toHaveLength(1)
    expect(boxes.map((box) => box.checked)).toEqual([true, false, true])
  })

  it('fills a custom dropdown through its hidden native select', async () => {
    document.body.innerHTML = `
      <div class="field">
        <span id="freq-label">Filing frequency</span>
        <button id="trigger" aria-haspopup="listbox" aria-labelledby="freq-label" aria-controls="freq">Monthly</button>
        <select id="freq" style="display:none">
          <option value="">Select...</option>
          <option value="m">Monthly</option>
          <option value="q">Quarterly</option>
        </select>
      </div>`
    const snapshot = buildSnapshot(1)
    const result = await applyFill([{ fieldId: refFor(snapshot, 'Filing frequency'), answer: 'Quarterly' }])
    expect(result.applied).toHaveLength(1)
    expect((document.getElementById('freq') as HTMLSelectElement).value).toBe('q')
  })

  it('opens and clicks a custom listbox option when no native select exists', async () => {
    document.body.innerHTML = `
      <div class="field">
        <span id="kind-label">Tax payer</span>
        <button id="trigger" aria-haspopup="listbox" aria-labelledby="kind-label" aria-controls="kind-list">Goods</button>
        <ul id="kind-list" role="listbox">
          <li role="option">Goods</li>
          <li role="option">Services</li>
        </ul>
      </div>`
    const clicked: string[] = []
    for (const option of Array.from(document.querySelectorAll('[role="option"]'))) {
      option.addEventListener('click', () => clicked.push(option.textContent ?? ''))
    }
    const snapshot = buildSnapshot(1)
    const result = await applyFill([{ fieldId: refFor(snapshot, 'Tax payer'), answer: 'Services' }])
    expect(result.applied).toHaveLength(1)
    expect(clicked).toEqual(['Services'])
  })

  it('refuses sensitive, disabled, read-only and file controls', async () => {
    document.body.innerHTML = `
      <form>
        <label for="pin">One-time code</label><input id="pin" autocomplete="one-time-code">
        <label for="pwd">Password</label><input id="pwd" type="password">
        <label for="dis">Disabled field</label><input id="dis">
        <label for="ro">Read only field</label><input id="ro" readonly>
        <label for="doc">Supporting document</label>
        <button id="upload" type="button">Upload</button>
        <input id="doc" type="file" style="display:none">
      </form>`
    const snapshot = buildSnapshot(1)
    const disabledRef = refFor(snapshot, 'Disabled field')
    document.getElementById('dis')!.setAttribute('disabled', '')
    const result = await applyFill([
      { fieldId: refFor(snapshot, 'One-time code'), answer: '123456' },
      { fieldId: refFor(snapshot, 'Password'), answer: 'secret' },
      { fieldId: disabledRef, answer: 'x' },
      { fieldId: refFor(snapshot, 'Read only field'), answer: 'x' },
      { fieldId: refFor(snapshot, 'Supporting document'), answer: 'file.pdf' },
    ])
    expect(result.applied).toEqual([])
    expect(result.skipped).toHaveLength(5)
    expect((document.getElementById('pin') as HTMLInputElement).value).toBe('')
    expect((document.getElementById('pwd') as HTMLInputElement).value).toBe('')
  })

  it('reports unknown and stale references as skipped', async () => {
    document.body.innerHTML = '<label for="name">Full name</label><input id="name">'
    const snapshot = buildSnapshot(1)
    const ref = refFor(snapshot, 'Full name')
    document.body.innerHTML = ''
    const result = await applyFill([
      { fieldId: 'sathi-field-999', answer: 'x' },
      { fieldId: ref, answer: 'x' },
    ])
    expect(result.applied).toEqual([])
    expect(result.skipped).toEqual(['sathi-field-999', ref])
  })

  it('opens a React-select style combobox and clicks the approved option', async () => {
    document.body.innerHTML = `
      <div class="form-group">
        <label for="tax-payer">Tax payer</label>
        <div class="uniform-input1__control" id="control">
          <div class="uniform-input1__value-container">
            <div class="uniform-input1__single-value">Select</div>
            <input id="tax-payer" role="combobox" aria-haspopup="true" aria-readonly="true"
              aria-autocomplete="list" style="opacity:0">
          </div>
        </div>
      </div>`
    const clicked: string[] = []
    document.getElementById('control')!.addEventListener('mousedown', () => {
      if (document.getElementById('menu')) return
      const menu = document.createElement('div')
      menu.id = 'menu'
      menu.setAttribute('role', 'listbox')
      menu.innerHTML = '<div role="option">Regular taxpayer</div>' +
        '<div role="option">Composition taxpayer</div>'
      for (const option of Array.from(menu.querySelectorAll('[role="option"]'))) {
        option.addEventListener('click', () => {
          clicked.push(option.textContent ?? '')
          menu.remove()
        })
      }
      document.body.appendChild(menu)
    })
    const snapshot = buildSnapshot(1)
    const result = await applyFill([
      { fieldId: refFor(snapshot, 'Tax payer'), answer: 'Composition taxpayer' },
    ])
    expect(result.applied).toHaveLength(1)
    expect(clicked).toEqual(['Composition taxpayer'])
  })
})
