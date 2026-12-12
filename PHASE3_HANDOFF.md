# Phase 3 handoff: speech and assisted form filling

## Current assistant visibility

Sathi is a Manifest V3 Chrome extension. Field detection runs on supported pages, while the user opens the native side panel from the toolbar. The panel has separate Fields and Assistant views; chat, sources, field highlights, and settings are visible only in that panel. The assistant never writes to the page on its own: highlights are temporary, and values are applied only after the user approves them in the panel.

Detection covers native inputs of any text-like type, selects, textareas, radio and checkbox groups, buttons, file inputs, contenteditable controls, custom dropdown triggers (`aria-haspopup`), late-attached fields, and open shadow roots. The observer rescans after interactions and periodically so fields generated on the same page (for example after a Calculate button) are picked up without a reload.

The assistant sends a fresh, structured page snapshot and the user's question to the configured server. The server calls the selected Groq or Gemini provider; credentials remain server-side. Chat history stays in panel memory and is cleared when the panel closes.

The assistant also receives the visible page outline (headings, instructions, button and link labels) and the user's interaction state: the focused or pinned field, and the section, button or link currently under the pointer.

## Speech-to-text

The composer has a microphone button backed by the Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`). Recording starts only after an explicit tap, a visible indicator shows the live interim transcript, and final transcripts are appended to the draft for review. Transcripts pass through the same `AgentRequest` path as typed chat and are sent only when the user presses Send. When the browser does not support speech input or microphone permission is denied, the panel explains why and typed chat still works. Audio is never stored by Sathi.

## Assisted fill

The server tool `propose_fill` validates each suggested value against the current snapshot and emits a `fill_proposal` event. It rejects sensitive, disabled, read-only, and unsupported fields, validates date, time, and number formats, and normalizes select, radio, and checkbox-group values to visible option labels. The page is never touched at proposal time.

The panel shows an approval card with one editable value per field. The user can deselect fields, edit values, and then approve the remaining fields; only then does the panel send `FILL_FIELDS` to the content script. The content script resolves each field reference, skips sensitive, disabled, read-only, and file controls, writes through native setters or option clicks, and dispatches `input` and `change` so framework trackers notice. It reports applied and skipped references back to the panel.

Pages can still change between proposal and approval, so stale references are reported as skipped rather than guessed. Sathi does not submit forms, click final actions, or export values; there is no automatic undo, but the user can edit or clear the fields on the page as usual. Values still never cross the message boundary from page to panel: the content script reads only labels, types, and option labels, never typed control values.
