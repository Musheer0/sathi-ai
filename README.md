# Sathi AI (Phase 1)

Manifest V3 Chrome extension: native side panel + page form-field detection.

## Install

```bash
pnpm install
pnpm generate:icons
pnpm build
```

Then open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `dist/`.

Clicking the toolbar icon opens the side panel. Visiting any page logs a one-time `[Sathi AI] content script ready` line in that page's DevTools console.

## Scope

No AI, no backend, no network requests, no autofill. Field **values are never read or sent**. Only labels, types, flags and option labels are sent from the page to the panel.

`host_permissions: ["<all_urls>"]` is required because detection is automatic on whatever page you are visiting — there is no per-site opt-in click. A stricter future mode could replace it with `activeTab` plus a user gesture, at the cost of requiring a click on each site. See `MANIFEST_NOTES.md` for permission justifications and `PRIVACY.md` for the plain-language privacy promise.
