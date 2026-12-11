# Sathi AI

Manifest V3 Chrome extension with a native side panel and page form-field detection.

## Build and load the extension

```bash
pnpm install
pnpm --filter @sathi/extension generate:icons
pnpm build
```

Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `packages/extension/dist/`.

The workspace has `packages/extension`, `packages/server`, and `packages/shared`. The server chat endpoint is currently an SSE stub; the extension has a development-only server test button. Copy `packages/server/.env.example` to `packages/server/.env` and set `EXTENSION_ID` to the ID shown on `chrome://extensions` so the server accepts the unpacked extension origin. Copy `packages/extension/.env.example` to `packages/extension/.env.local` to override the development server origin.

Clicking the toolbar icon opens the side panel. Visiting any page logs a one-time `[Sathi AI] content script ready` line in that page's DevTools console.

## Scope

No AI, no backend, no network requests, no autofill. Field **values are never read or sent**. Only labels, types, flags and option labels are sent from the page to the panel.

`host_permissions: ["<all_urls>"]` is required because detection is automatic on whatever page you are visiting — there is no per-site opt-in click. A stricter future mode could replace it with `activeTab` plus a user gesture, at the cost of requiring a click on each site. See `MANIFEST_NOTES.md` for permission justifications and `PRIVACY.md` for the plain-language privacy promise.
