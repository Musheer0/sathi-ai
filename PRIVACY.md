# Privacy — Sathi AI

Sathi AI helps you see what form fields are on a web page.

**What we read:** the visible structure of form fields — their labels, help-text
labels, field types, flags such as required/disabled, and the option labels of
dropdowns. We also read the page title and address so the panel can show which
page you are on.

**What we never read:** what you type, select or check. We never read input
values, checkbox state, text area content, or contenteditable content. Password,
one-time-code and payment fields are marked "sensitive" so future features can
refuse them.

**What we never do:** no AI calls, no backend, no network requests, no analytics,
no autofill, and no changes to the website. The only thing we add to a page is an
invisible overlay used to highlight a field you point at.

**Where data goes:** nowhere outside your browser. Field metadata travels only
between the page, the background service worker and the side panel. Nothing is
stored on disk and nothing is sent to us or to any server.
