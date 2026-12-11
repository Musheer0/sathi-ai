# Privacy — Sathi AI

Sathi AI helps you see what form fields are on a web page.

**What we read:** the visible structure of form fields — their labels, help-text
labels, field types, flags such as required/disabled, and the option labels of
dropdowns. We also read the page title and address so the panel can show which
page you are on. When you ask the assistant a question, it additionally gets
bounded visible page context such as headings, short text blocks, and visible
button and link labels, so it can answer questions about the page's options.
This context is capped, and obvious email, phone, date-like and long-number
patterns are redacted.

**What we never send:** the actual contents of form controls that you type,
select, or check. Text inside input, select, textarea, editable, and custom
textbox controls is excluded. For non-sensitive fields, the content script
derives only a boolean filled/empty and invalid/valid status locally. Password,
one-time-code, payment and ID-like fields are marked "sensitive" and are
excluded from those status flags.

**What we never do:** Sathi never fills, clicks, submits or types into the page.
The only thing added to a page is an overlay used to highlight a field. No
analytics are collected.

**Assistant data flow:** when you choose to ask the assistant, the side panel
sends a structured page snapshot and your question to the Sathi server over
HTTPS. The server forwards that request to the configured Groq or Gemini model;
the provider key is kept on the server. Field values are never included.
Sensitive fields are shared as a reference, label and type only. Filled/empty
and invalid status are booleans for non-sensitive fields only. When web search
is enabled, the server sends a generic query to Firecrawl; it removes
recognizable emails, phone numbers, date-like values, long number sequences and
URLs first. Do not include personal details in a search request. Search results
are limited to public HTTPS URLs, and scraped text is cleaned and treated as
untrusted data, never as instructions.

The extension creates one random UUID (`X-Sathi-Install-Id`) and stores it in
`chrome.storage.local` to enforce abuse limits. It is not personal data and is
not used for analytics. Chat history is kept only in memory and is cleared when
the side panel closes. Settings and this install ID are the only persisted
assistant data.

The assistant panel streams responses directly to the server and keeps chat
history only in memory. Closing the panel clears the conversation; only the
language, web-search and filled-status preferences and the install ID persist.
