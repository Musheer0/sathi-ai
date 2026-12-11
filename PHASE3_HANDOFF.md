# Phase 3 handoff: speech and assisted form filling

## Current assistant visibility

Sathi is a Manifest V3 Chrome extension. Field detection runs on supported pages, while the user opens the native side panel from the toolbar. The panel has separate Fields and Assistant views; chat, sources, field highlights, and settings are visible only in that panel. The assistant does not overlay answers onto page controls or modify the page. Its only page effect is a temporary field-highlight overlay.

The assistant sends a fresh, structured page snapshot and the user's question to the configured server. The server calls the selected Groq or Gemini provider; credentials remain server-side. Chat history stays in panel memory and is cleared when the panel closes.

## Speech-to-text seam

Speech input should produce a transcript and pass it through the same `AgentRequest` path as typed chat. Reuse the current context refresh, request validation, stream cancellation, error handling, and language settings rather than adding a second model or server route. Microphone permission, recording state, transcript review, and explicit send should be designed before implementation; do not silently transmit audio or transcripts.

## Assisted-fill seam (not implemented)

The current assistant tools only describe fields, search when enabled, and request highlights. They do not fill, click, or submit forms. A future fill flow must remain a proposal-and-confirmation flow:

1. The model may request a structured `propose_fill` suggestion for eligible fields; this must not itself mutate the page.
2. Show the proposed field/value pairs in the side panel and require an explicit user confirmation before applying anything.
3. Before application, verify the captured tab and current page snapshot still match the proposal. The content script should accept only validated field references from that current snapshot.
4. Keep sensitive fields out of scope, including passwords, one-time codes/OTPs, payment details, government identifiers, and CAPTCHA controls. Never trigger final submission, confirmation, payment, or other irreversible actions.
5. Apply only confirmed values, report skipped or stale fields clearly, and provide a way to review or undo changes where the page permits it.

Do not passively read existing control values to create suggestions. Any change to the current data-sharing boundary or permission model needs a separate privacy and security review before implementation.
