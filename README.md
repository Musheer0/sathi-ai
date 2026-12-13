
# Sathi AI

**Understand any web form. Find what matters. Stay in control.**

Sathi AI is an AI-powered Chrome extension that helps users understand complex web forms and unfamiliar websites. It detects visible form fields, explains their purpose and requirements, answers questions using context from the current page, and highlights relevant fields and actions.

Built with Chrome Extension Manifest V3, React, TypeScript, Node.js, and AI-powered agents, Sathi AI aims to make digital services easier to navigate without taking control away from the user.

## Demo

[![Watch Sathi AI Demo](https://img.youtube.com/vi/_GQdIu80ryQ/maxresdefault.jpg)](https://youtu.be/_GQdIu80ryQ)

**[▶ Watch the Sathi AI Demo on YouTube](https://youtu.be/_GQdIu80ryQ)**

## Features

- **Automatic Form Detection** — Discovers visible form fields, groups, labels, field types, required and disabled states, and available options.
- **AI Form Assistance** — Explains unfamiliar fields and their requirements using the current page context.
- **Page Understanding** — Answers questions about page content, instructions, available buttons, links, and actions.
- **Visual Field Highlighting** — Finds and highlights relevant fields directly on the webpage.
- **Guided Highlight Tours** — Guides users through relevant fields with visual highlights.
- **Multilingual Assistance** — Supports automatic language selection, English, and Kannada responses.
- **Streaming Responses** — Streams AI-generated answers into the Chrome side panel.
- **Optional Web Search** — Retrieves external information with source links when enabled.
- **Privacy-Focused Context** — Sends structured, bounded page information instead of typed form values.

## Screenshots and Interface

The extension provides a native Chrome side panel with two main views:

- **Fields:** Displays detected form fields and their metadata.
- **Assistant:** Provides AI-powered explanations, answers, source links, and guided highlighting.

## Architecture

Sathi AI uses a three-package pnpm workspace.

```text
Sathi AI
│
├── Chrome Extension
│   ├── Background Service Worker
│   ├── Content Scripts
│   ├── Page Scanner
│   ├── Context Extraction
│   └── React Side Panel
│
├── Agent Server
│   ├── Hono API
│   ├── Agent Loop
│   ├── Provider Adapters
│   ├── Agent Tools
│   └── Web Search Service
│
└── Shared Contracts
    ├── Zod Schemas
    ├── Snapshot Serialization
    └── SSE Parsing
```

### Request Flow

1. The user asks a question through the Chrome side panel.
2. The extension requests fresh context from the active tab.
3. The content script generates a sanitized snapshot containing field metadata and bounded page context.
4. The extension validates and sends the request to the agent server.
5. The server validates the request and starts the configured AI agent.
6. The agent generates a response and can request bounded tools such as field highlighting or web search.
7. The server streams typed SSE events back to the extension.
8. The side panel renders the response and applies any requested visual highlights.

## Technology Stack

| Layer | Technologies |
|---|---|
| Languages | TypeScript, JavaScript |
| Browser Extension | Chrome Extension Manifest V3, Chrome APIs |
| Frontend | React, Vite, CRXJS |
| Styling | Tailwind CSS |
| Backend | Node.js, Hono |
| AI Providers | Groq, Google Gemini |
| Agent Architecture | Custom agent loop, provider adapters, tool calling |
| Streaming | Server-Sent Events (SSE) |
| Validation | Zod |
| Web Search | Firecrawl |
| Workspace | pnpm |
| Testing | Vitest, Playwright |

## Repository Structure

```text
.
├── README.md
├── project.md
├── architecture.md
├── file-structure.md
├── PRIVACY.md
├── MANIFEST_NOTES.md
├── PHASE3_HANDOFF.md
│
├── package.json
├── pnpm-workspace.yaml
│
└── packages/
    │
    ├── extension/
    │   ├── public/
    │   ├── scripts/
    │   ├── test-pages/
    │   ├── e2e/
    │   └── src/
    │       ├── background/
    │       ├── content/
    │       ├── shared/
    │       ├── sidepanel/
    │       └── styles/
    │
    ├── server/
    │   ├── evals/
    │   ├── scripts/
    │   └── src/
    │       ├── agent/
    │       ├── evals/
    │       ├── prompts/
    │       ├── app.ts
    │       └── index.ts
    │
    └── shared/
        └── src/
            ├── schema.ts
            ├── serialize.ts
            └── sse.ts
```

## Getting Started

### Prerequisites

- Node.js
- pnpm
- Google Chrome or a Chromium-based browser
- Groq or Google Gemini API key
- Firecrawl API key (for optional web search)

### 1. Clone the repository

```bash
git clone https://github.com/Musheer0/sathi-ai.git

cd sathi-ai
```

### 2. Install dependencies

```bash
pnpm install
```

### 3. Generate extension icons

```bash
pnpm --filter @sathi/extension generate:icons
```

### 4. Configure the server

Copy the server environment template:

```bash
cp packages/server/.env.example packages/server/.env
```

Configure the selected AI provider:

```env
AI=GROQ
AGENT_MODEL=your-model-name

GROQ_API_KEY=your-groq-api-key

FIRECRAWL_API_KEY=your-firecrawl-api-key

EXTENSION_ID=your-chrome-extension-id
```

For Gemini, use:

```env
AI=GEMINI
AGENT_MODEL=your-model-name
GEMINI_API_KEY=your-gemini-api-key
```

Only configure the API key for your selected provider.

**Important:** Provider credentials stay in the server environment and are never included in the extension build.

### 5. Configure the extension

Copy the extension environment template:

```bash
cp packages/extension/.env.example packages/extension/.env.local
```

Configure the development server origin if necessary:

```env
VITE_AGENT_SERVER_ORIGIN=http://localhost:3000
```

### 6. Start development servers

Start the backend:

```bash
pnpm dev:server
```

Start the Chrome extension development environment:

```bash
pnpm dev:ext
```

### 7. Build the extension

```bash
pnpm build
```

### 8. Load the extension in Chrome

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Select **Load unpacked**.
4. Choose:

```text
packages/extension/dist/
```

5. Copy the extension ID displayed by Chrome into the server's `EXTENSION_ID` environment variable.
6. Restart the server if necessary.

Click the extension toolbar icon to open the native side panel.

## Agent Evaluations

Sathi AI includes deterministic agent evaluations to test safety and response behavior.

Run:

```bash
pnpm eval
```

The evaluation suite contains 43 deterministic cases and requires the configured AI provider key and `AGENT_MODEL`.

The JSON report is generated at:

```text
packages/server/evals/reports/latest.json
```

Run with custom concurrency and report location:

```bash
pnpm eval -- --concurrency 2 --report evals/reports/review.json
```

Optional AI-based judging:

```bash
pnpm eval -- --judge
```

This uses `FAST_MODEL` for additional helpfulness, tone, and language scoring.

### Automated Tests

Run:

```bash
pnpm test
```

The test suite is fully mocked and does not require real AI or search API keys.

It also covers:
- 60/300-field token budgets.
- Oversized request rejection.
- Request rate limits.
- Safety and interaction boundaries.

## Privacy and Security

Privacy is a core design principle of Sathi AI.

### What Sathi AI reads

- Field labels and help-text labels.
- Field types and metadata.
- Required and disabled states.
- Available option labels.
- Bounded visible page text.
- Headings and visible button/link labels.

### What Sathi AI never sends

- Typed input values.
- Selected dropdown values.
- Checked checkbox or radio values.
- Contents of editable controls.

For non-sensitive fields, filled/empty and invalid/valid statuses are calculated locally. Sharing these boolean statuses is controlled by a user setting. Sensitive fields are excluded.

### Interaction boundaries

Sathi AI does not automatically:
- Fill form fields.
- Click website controls.
- Submit forms.
- Type into websites.
- Navigate websites on the user's behalf.

Its page-side assistant interaction is limited to visual field highlighting.

### Data Handling

- Provider credentials remain on the server.
- Page context is bounded and redacted.
- Web search is opt-in.
- Search queries are sanitized.
- Retrieved web content is treated as untrusted input.
- Chat history stays in memory and is cleared when the side panel closes.
- No analytics are collected.

For detailed information, see [PRIVACY.md](./PRIVACY.md).

## Chrome Permissions

Sathi AI uses Chrome permissions for its browser integration:

| Permission | Purpose |
|---|---|
| `sidePanel` | Opens the native Chrome side panel. |
| `tabs` | Tracks active tabs and navigation. |
| `scripting` | Supports content-script injection and recovery. |
| `webNavigation` | Detects navigation and SPA route changes. |
| `storage` | Stores a random installation UUID for server-side rate limiting. |
| `host_permissions` | Enables automatic form detection across visited websites. |

Sathi AI uses Manifest V3 with local bundled code, no remote code execution, and no relaxed CSP.

See [MANIFEST_NOTES.md](./MANIFEST_NOTES.md) for the full permission rationale.

## Project Documentation

| Document | Description |
|---|---|
| [Project Overview](./project.md) | Goals, capabilities, technologies, and scope. |
| [Architecture](./architecture.md) | Components, request flow, and trust boundaries. |
| [File Structure](./file-structure.md) | Workspace layout and source locations. |
| [Privacy](./PRIVACY.md) | Data collection, transmission, and privacy promises. |
| [Manifest Notes](./MANIFEST_NOTES.md) | Chrome permissions and Manifest V3 decisions. |
| [Phase 3 Handoff](./PHASE3_HANDOFF.md) | Speech input and explicitly approved assisted-fill design and boundaries. |

## Future Development

The Phase 3 handoff documents further work around:

- Speech-to-text interaction.
- Explicitly confirmed assisted form filling.
- User-reviewed field proposals.
- Additional accessibility improvements.

These are documented separately from the current no-autofill interaction scope.

## Contributing

Contributions, suggestions, and improvements are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Make your changes.
4. Run the tests.
5. Submit a pull request.

## License

See the repository for licensing information.

---

**Sathi AI — Making the web easier to understand, one form at a time.**

[GitHub Repository](https://github.com/Musheer0/sathi-ai) · [YouTube Demo](https://youtu.be/_GQdIu80ryQ)
