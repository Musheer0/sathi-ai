# Sathi AI Architecture

Sathi AI is split into a browser extension, an agent server, and a shared
contracts package. The extension inspects the active page locally. When the
user asks a question, it requests fresh context and sends a validated,
value-free snapshot to the server. The server streams the answer and any
highlight instructions back to the side panel.

## Components

### Chrome extension

- **Background service worker** tracks active tabs and navigation, configures
  the side panel, and sends tab changes to the panel.
- **Content script** scans visible form controls, resolves labels and groups,
  and maintains field references used for highlighting.
- **On-demand page context extraction** collects bounded headings, short
  visible text, step indicators, and labels for visible buttons and links.
  Editable text and control contents are excluded.
- **React side panel** shows the field list and assistant, refreshes the active
  tab snapshot, manages settings and in-memory conversation history, and
  applies highlight events to the page.
- **Extension agent client** asks the content script for fresh assistant
  context, validates the request, and consumes the server's SSE stream.

### Agent server

- **Hono API** exposes a health endpoint and `POST /v1/agent/chat`.
- **Request boundary** validates payloads against shared Zod schemas, enforces
  body-size and installation-ID requirements, applies rate limits, and accepts
  only configured extension/development origins.
- **Agent loop** builds the model conversation from the question, recent
  in-memory history, page snapshot, user state, and language setting. It
  streams model output and bounded tool results as typed events.
- **Model providers** adapt the agent interface to the configured Groq or
  Gemini provider. Provider credentials remain in the server environment.
- **Tools** can identify fields to highlight or clear existing assistant
  highlights. Web search is available only when enabled in request settings
  and configured on the server.
- **Search service** sanitizes queries, limits and caches searches, restricts
  results to public HTTPS sources, and treats retrieved page text as untrusted
  input.

### Shared package

`packages/shared` defines the validated request, page context, snapshot,
highlight, and stream-event schemas. It also provides snapshot serialization
and SSE parsing so the client and server agree on the wire format.

## Request and response flow

```text
User asks in side panel
  -> side panel requests fresh context from the active tab's content script
  -> content script returns a sanitized snapshot, page context, and user state
  -> extension validates and sends POST /v1/agent/chat
  -> server validates, rate-limits, and starts the agent
  -> configured model streams answer text and may request bounded tools
  -> server emits typed SSE events
  -> side panel renders Markdown and applies any field highlights
```

The extension refreshes the page context for each question rather than relying
on an old scan. Conversation history is kept in the side panel's memory and
limited to recent turns. Changing the active page resets that conversation.

## Data boundaries

- The scanner reads field metadata such as labels, kinds, required/disabled
  flags, and option labels. It does not send typed, selected, or checked
  contents.
- For non-sensitive fields, a local boolean filled/empty or invalid/valid
  status may be shared if the user enables that setting. Sensitive fields are
  excluded from those status flags.
- Page text context is bounded, excludes editable controls, and is redacted
  before transmission. The assistant receives labels of available actions,
  not permission to invoke them.
- Web search is opt-in and uses a sanitized generic query. Retrieved text is
  treated as untrusted data rather than instructions.
- The server owns model and search-provider credentials. They are not bundled
  into the extension.
- Chat history is not persisted by the extension; closing the panel clears it.

## Interaction boundary

Assistant tools can request highlights for fields in the current snapshot.
They cannot click controls, fill fields, submit forms, or navigate the page.
The only page-side change made by the assistant is a visual highlight overlay
that the user can clear.

For the plain-language privacy statement and Chrome permission rationale, see
[PRIVACY.md](./PRIVACY.md) and [MANIFEST_NOTES.md](./MANIFEST_NOTES.md).
