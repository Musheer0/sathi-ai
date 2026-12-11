import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MarkdownContent } from './MarkdownContent'

describe('MarkdownContent', () => {
  it('renders Kannada formatting and links in assistant content', () => {
    const content = `SSP ID ಅನ್ನು **“Know SSP ID”** ಲಿಂಕ್ ಮೂಲಕ ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಪಡೆಯಬಹುದು.

ಈ ಲಿಂಕ್ ತೆರೆಯುವಾಗ ನಿಮ್ಮ ಕಾಲೇಜು-ವಿಭಾಗದ ವಿವರಗಳನ್ನು (ಹೆಸರು, DOB ಇತ್ಯಾದಿ) ನಮೂದಿಸಿ.

**ಲಿಂಕ್:** https://ssp.karnataka.gov.in/ssp/KnowSSPID

**ಮುಂದಿನ ಕ್ರಮ:** ಹೈಲೈಟ್ ಆಗಿರುವ **Enter Student ID** ಕ್ಷೇತ್ರದಲ್ಲಿ ಪಡೆಯಲಾದ SSP ID ಅನ್ನು ಟೈಪ್ ಮಾಡಿ.`
    const html = renderToStaticMarkup(<MarkdownContent content={content} />)

    expect(html).toContain('<strong>“Know SSP ID”</strong>')
    expect(html).toContain('<strong>Enter Student ID</strong>')
    expect(html).toContain(
      '<a href="https://ssp.karnataka.gov.in/ssp/KnowSSPID" target="_blank" rel="noopener noreferrer"',
    )
    expect(html).toContain('<p class="')
  })

  it('does not make non-HTTPS Markdown links clickable or render raw HTML', () => {
    const html = renderToStaticMarkup(
      <MarkdownContent content={'[unsafe](javascript:alert(1)) [insecure](http://example.com) ![tracking image](https://example.com/pixel.png)\n\n<img src=x onerror=alert(1)>'} />,
    )

    expect(html).not.toContain('<a ')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('pixel.png')
    expect(html).not.toContain('javascript:')
  })
})
