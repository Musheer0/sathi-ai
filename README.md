# Sathi AI

Manifest V3 Chrome extension with a native side panel and page form-field detection.

## Build and load the extension

```bash
pnpm install
pnpm --filter @sathi/extension generate:icons
pnpm build
```

Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `packages/extension/dist/`.

The workspace has `packages/extension`, `packages/server`, and `packages/shared`. The server streams agent responses and supports Groq or Gemini, selected with `AI=GROQ` or `AI=GEMINI`; provider keys stay in the server environment and never enter the extension build. Copy `packages/server/.env.example` to `packages/server/.env`, set the selected provider key, `FIRECRAWL_API_KEY`, and `AGENT_MODEL`, and set `EXTENSION_ID` to the ID shown on `chrome://extensions` so the server accepts the unpacked extension origin. Copy `packages/extension/.env.example` to `packages/extension/.env.local` to override the development server origin.

Start the server with `pnpm dev:server` and the extension with `pnpm dev:ext`. The side panel currently has a development-only server test button; the full assistant chat experience is still being built. Server-side web search runs only when enabled in settings and uses sanitized generic queries. Clicking the toolbar icon opens the side panel. Visiting any page logs a one-time `[Sathi AI] content script ready` line in that page's DevTools console.

## Scope

No autofill or page interaction is performed. Field **values are never read or sent**. Only labels, types, flags and option labels are sent from the page to the panel and, when asking the assistant, to the configured server-side AI provider.

`host_permissions: ["<all_urls>"]` is required because detection is automatic on whatever page you are visiting — there is no per-site opt-in click. A stricter future mode could replace it with `activeTab` plus a user gesture, at the cost of requiring a click on each site. See `MANIFEST_NOTES.md` for permission justifications and `PRIVACY.md` for the plain-language privacy promise.
