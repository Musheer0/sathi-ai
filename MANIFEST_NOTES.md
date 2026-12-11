# Manifest notes (JSON has no comments)

`manifest.json` is generated from `vite.config.ts` by `@crxjs/vite-plugin`.

## Permissions

- `sidePanel` — required to register `sidepanel.html` as the native side panel and to call `chrome.sidePanel.setPanelBehavior` so the toolbar action opens it.
- `tabs` — required to resolve the active tab (id, url, title) for both panel and background routing, and to know which tab a snapshot belongs to.
- `scripting` — needed to reinject the content script into already-open tabs after install/update, and as the one-time retry path when the panel asks for a snapshot from a page with no live content script.
- `webNavigation` — needed for reliable main-frame navigation signals (`onCommitted`, `onHistoryStateUpdated`, `onReferenceFragmentUpdated`), including SPA route changes that `tabs.onUpdated` misses.
- `storage` — stores only a random install UUID used by the assistant server for rate limiting.

## Other manifest choices

- `host_permissions: ["<all_urls>"]` is needed because detection is automatic on any page the user visits, with no per-site opt-in click. A stricter future mode could use `activeTab` plus a user gesture.
- `background.service_worker` is an ES module (`type: "module"`) so the generated worker can use static imports; no critical state is kept in it.
- `content_scripts` uses `matches: ["<all_urls>"]`, `run_at: "document_idle"`, `all_frames: false`. Iframes (and closed shadow roots) are explicitly out of scope for Phase 1.
- `side_panel.default_path` points at `sidepanel.html`; there is deliberately **no** `action.default_popup`, so clicking the toolbar icon opens the side panel instead of a popup.
- Icons are generated from `public/icons/icon.svg` by `pnpm generate:icons` into 16/32/48/128 PNGs.
- The server origin is added from `VITE_AGENT_SERVER_ORIGIN` (defaults to `http://localhost:3000` for development). The assistant side panel will connect directly to that origin; streaming will not be proxied through the service worker.
- No `externally_connectable`, no `unsafe-eval`, and no remote code. The default MV3 CSP applies (`script-src 'self'; object-src 'self'`); there is no custom CSP relaxation.
- The generated content script is a tiny loader that dynamically imports web-accessible chunks (CRXJS approach). Those chunks are bundled local files; no remote code is fetched.
