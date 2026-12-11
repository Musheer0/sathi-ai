# Repository File Structure

This is a source-oriented map of the pnpm workspace. Build output and
dependencies are omitted.

```text
.
├── README.md
├── project.md
├── file-structure.md
├── architecture.md
├── PRIVACY.md
├── MANIFEST_NOTES.md
├── PHASE3_HANDOFF.md
├── package.json                 # Root workspace commands
├── pnpm-workspace.yaml
└── packages/
    ├── extension/               # Chrome Manifest V3 extension
    │   ├── public/              # Extension icons and static assets
    │   ├── scripts/             # Icon and test-page generation
    │   ├── test-pages/          # Local pages for scanner and interaction tests
    │   ├── e2e/                 # Playwright extension tests and helpers
    │   └── src/
    │       ├── background/      # Service worker and tab/navigation events
    │       ├── content/         # Page scanning, context, labels, highlights
    │       ├── shared/          # Extension message and browser-side types
    │       ├── sidepanel/       # React UI, assistant client, settings, hooks
    │       └── styles/          # Shared side-panel styles
    ├── server/                  # Agent API and model integrations
    │   ├── evals/               # Evaluation cases and deterministic fixtures
    │   ├── scripts/             # Evaluation and build helper scripts
    │   └── src/
    │       ├── agent/           # Agent loop, tools, providers, search
    │       ├── evals/           # Evaluation runner and scoring
    │       ├── prompts/         # System prompt
    │       ├── app.ts           # HTTP routes, validation, SSE, limits
    │       └── index.ts         # Node server entry point
    └── shared/                  # Contracts consumed by extension and server
        └── src/
            ├── schema.ts        # Zod request, context, and event schemas
            ├── serialize.ts     # Snapshot serialization and text handling
            └── sse.ts           # Server-Sent Events parsing
```

## Where to make changes

- **Page scanning or safe context extraction:** `packages/extension/src/content/`
- **Side-panel presentation and assistant UX:**
  `packages/extension/src/sidepanel/`
- **Extension-to-page or extension-internal messages:**
  `packages/extension/src/shared/`
- **Agent endpoint, provider loop, tools, or web search:**
  `packages/server/src/`
- **Contracts or serialization shared across packages:**
  `packages/shared/src/`
- **Browser integration coverage:** `packages/extension/e2e/`
- **Privacy and permission rationale:** `PRIVACY.md` and `MANIFEST_NOTES.md`

Package-level scripts and dependencies are defined in each package's
`package.json`; workspace-level commands are in the root `package.json`.
