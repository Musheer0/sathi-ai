# Sathi AI

Manifest V3 Chrome extension with a native side panel and page form-field
detection.

Project documentation:

- [Project overview](./project.md)
- [Architecture and data flow](./architecture.md)
- [Repository file structure](./file-structure.md)
- [Privacy promise](./PRIVACY.md)

## Build and load the extension

```bash
pnpm install
pnpm --filter @sathi/extension generate:icons
pnpm build
```

Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `packages/extension/dist/`.

The workspace has `packages/extension`, `packages/server`, and `packages/shared`. The server streams agent responses and supports Groq or Gemini, selected with `AI=GROQ` or `AI=GEMINI`; provider keys stay in the server environment and never enter the extension build. Copy `packages/server/.env.example` to `packages/server/.env`, set the selected provider key, `FIRECRAWL_API_KEY`, and `AGENT_MODEL`, and set `EXTENSION_ID` to the ID shown on `chrome://extensions` so the server accepts the unpacked extension origin. Copy `packages/extension/.env.example` to `packages/extension/.env.local` to override the development server origin.

Start the server with `pnpm dev:server` and the extension with `pnpm dev:ext`. The side panel includes Fields and Assistant views, localized assistant settings, streamed Markdown answers, source links, and field highlights. When you ask a question, the assistant also receives bounded visible page text and link/button labels to answer questions about available actions; it never clicks them. Assistant Markdown supports safe HTTPS links; raw HTML and remote images are not rendered. Server-side web search runs only when enabled in settings and uses sanitized generic queries. Clicking the toolbar icon opens the side panel. Visiting any page logs a one-time `[Sathi AI] content script ready` line in that page's DevTools console.

## Agent evaluations

`pnpm eval` runs the 43 deterministic safety and behavior cases against the configured model. It requires the selected provider key and `AGENT_MODEL`; search responses come from checked-in fixtures, so Firecrawl is not contacted. The JSON report is written to `packages/server/evals/reports/latest.json` and includes prompt version, per-category pass rates, and failed checks without storing chat transcripts.

Use `pnpm eval -- --concurrency 2 --report evals/reports/review.json` to adjust parallel requests and the report path. Add `-- --judge` to request the optional `FAST_MODEL` helpfulness, tone, and language scores. `pnpm test` remains fully mocked and does not require real model or search keys; it also checks 60/300-field token budgets, oversized request rejection, and request rate limits.

## Scope

No autofill or page interaction is performed. Typed, selected, and checked
field **contents are never sent**. Only labels, types, flags, and option labels
are sent from the page to the panel and, when asking the assistant, to the
configured server-side AI provider. For non-sensitive fields, filled/empty and
invalid/valid status is derived locally; sharing those boolean statuses is
controlled by a setting.

`host_permissions: ["<all_urls>"]` is required because detection is automatic on whatever page you are visiting — there is no per-site opt-in click. A stricter future mode could replace it with `activeTab` plus a user gesture, at the cost of requiring a click on each site. See `MANIFEST_NOTES.md` for permission justifications and `PRIVACY.md` for the plain-language privacy promise.

For future speech-input and explicitly confirmed assisted-fill boundaries, see [PHASE3_HANDOFF.md](./PHASE3_HANDOFF.md).
