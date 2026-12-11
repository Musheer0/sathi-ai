import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AssistantView } from './AssistantView'

describe('AssistantView Markdown messages', () => {
  it('renders assistant Markdown while keeping user messages literal', () => {
    const url = 'https://ssp.karnataka.gov.in/ssp/KnowSSPID'
    const html = renderToStaticMarkup(
      <AssistantView
        language="kn"
        status="ready"
        reason=""
        messages={[
          { id: 'user-1', role: 'user', content: '**plain user text**' },
          {
            id: 'assistant-1',
            role: 'assistant',
            content: `**“Know SSP ID”** ಲಿಂಕ್ ಮೂಲಕ ಪಡೆಯಿರಿ.\n\n[ಲಿಂಕ್](${url})`,
          },
        ]}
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
      />,
    )

    expect(html).toContain('<strong>“Know SSP ID”</strong>')
    expect(html).toContain(`<a href="${url}"`)
    expect(html).toContain('**plain user text**')
    expect(html).not.toContain('<strong>plain user text</strong>')
  })
})
