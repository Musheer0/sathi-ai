import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { AssistantUiMessage } from '../assistantTypes'
import { AssistantView } from './AssistantView'

function render(messages: AssistantUiMessage[], language: 'en' | 'kn' = 'en'): string {
  return renderToStaticMarkup(
    <AssistantView
      language={language}
      status="ready"
      reason=""
      messages={messages}
      streaming={false}
      statusText=""
      hasHighlightedField={false}
      hasActiveHighlights={false}
      fieldLabels={new Map()}
      tourState={null}
      onSend={() => undefined}
      onNewChat={() => undefined}
      onHoverField={() => undefined}
      onClearHover={() => undefined}
      onPinField={() => undefined}
      onShowAll={() => undefined}
      onStartTour={() => undefined}
      onClearHighlights={() => undefined}
      onTourPrevious={() => undefined}
      onTourNext={() => undefined}
      onExitTour={() => undefined}
      onFill={() => undefined}
    />,
  )
}

describe('AssistantView Markdown messages', () => {
  it('renders assistant Markdown while keeping user messages literal', () => {
    const url = 'https://ssp.karnataka.gov.in/ssp/KnowSSPID'
    const html = render([
      { id: 'user-1', role: 'user', content: '**plain user text**' },
      {
        id: 'assistant-1',
        role: 'assistant',
        content: `**“Know SSP ID”** ಲಿಂಕ್ ಮೂಲಕ ಪಡೆಯಿರಿ.\n\n[ಲಿಂಕ್](${url})`,
      },
    ], 'kn')

    expect(html).toContain('<strong>“Know SSP ID”</strong>')
    expect(html).toContain(`<a href="${url}"`)
    expect(html).toContain('**plain user text**')
    expect(html).not.toContain('<strong>plain user text</strong>')
  })

  it('shows a review card for proposed values with an approve button', () => {
    const html = render([{
      id: 'assistant-1',
      role: 'assistant',
      content: 'I can fill these.',
      fillProposals: [
        { ref: 'sathi-field-1', label: 'Full name', kind: 'text', value: 'Asha' },
        { ref: 'sathi-field-2', label: 'State', kind: 'select', value: 'Karnataka', options: ['Karnataka', 'Kerala'] },
      ],
    }])

    expect(html).toContain('Review before filling')
    expect(html).toContain('Full name')
    expect(html).toContain('value="Asha"')
    expect(html).toContain('Fill 2 fields')
  })

  it('reports the outcome once the page accepted the approved values', () => {
    const html = render([{
      id: 'assistant-1',
      role: 'assistant',
      content: 'Done.',
      fillProposals: [{ ref: 'sathi-field-1', label: 'Full name', kind: 'text', value: 'Asha' }],
      fillStatus: { applied: ['sathi-field-1'], skipped: [] },
    }])

    expect(html).toContain('Filled 1 field.')
    expect(html).not.toContain('Review before filling')
  })
})
