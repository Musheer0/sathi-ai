# Sathi AI Project Overview

Sathi AI is a Chrome extension that helps people understand web forms and the
steps on a page. It detects visible form fields, explains their labels and
requirements, and can answer questions using bounded context from the current
page.

## Goals

- Make complex or unfamiliar forms easier to understand.
- Help users find a field or page action by describing it or highlighting it.
- Keep the user in control: the extension explains and points, but does not
  operate the website on the user's behalf.
- Minimize the page data sent to the assistant.

## Current capabilities

- A Manifest V3 extension with a Chrome side panel for the current tab.
- Form-field discovery, grouping, labels, field types, required/disabled state,
  and option labels.
- Assistant answers streamed into the panel and rendered as Markdown.
- Bounded page context, including headings, short visible text, and button/link
  labels, for questions about a page's contents or available actions.
- Field highlighting and guided highlight tours.
- Assistant language settings for automatic, English, or Kannada responses.
- Optional web search, with source links in responses.
- A server-side provider configuration for Groq or Gemini; credentials are
  kept on the server.

## Privacy and interaction boundaries

- Typed, selected, and checked control values are not sent to the assistant.
- For non-sensitive fields, filled/empty and invalid/valid status is derived
  locally. Sharing these status flags with the assistant is controlled by a
  setting.
- Visible page context is bounded and text patterns resembling contact or
  identification details are redacted.
- The extension does not fill, click, submit, or type into the website.
- Chat history is held in memory and is cleared when the side panel closes.
- Web search is opt-in. Search queries are sanitized before being sent to the
  search provider.

See [PRIVACY.md](./PRIVACY.md) for the full privacy explanation and
[architecture.md](./architecture.md) for the data flow and trust boundaries.

## Technology

| Area | Technologies |
| --- | --- |
| Browser extension | Chrome Manifest V3, React, TypeScript, Vite |
| Agent API | Node.js, Hono, TypeScript, Server-Sent Events |
| Model providers | Groq or Gemini, selected by server configuration |
| Optional web search | Firecrawl |
| Shared contracts | TypeScript, Zod |
| Tests | Vitest and Playwright |

## Development

The repository is a pnpm workspace containing the extension, server, and shared
contracts. See [README.md](./README.md) for installation, environment
configuration, development commands, and loading the unpacked extension in
Chrome.

## Non-goals

- Automatically filling or submitting forms.
- Clicking page controls or navigating a website for the user.
- Reading or transmitting the user's field contents.
- Replacing official websites, legal advice, or professional guidance.
