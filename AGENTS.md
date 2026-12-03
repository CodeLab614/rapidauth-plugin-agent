# AGENTS.md - RapidAuth AI Agent plugin

Guidelines for engineers and AI coding agents working in
`CodeLab614/rapidauth-plugin-agent`.

## Plugin identity & compatibility

- **Plugin ID**: `agent` (declared in [`plugin.json`](plugin.json))
- **Current version**: `0.10.0`
- **Host compatibility (`coreRange`)**: `since: "2.13.0"`, `before: "3.0.0"`
- **Installed path inside RapidAuth**: `plugins/agent/`
- **Dashboard route**: `/dashboard/extensions/agent`
- **Streaming chat API route**: `POST /api/extensions/agent/chat`
- **Dictation API route**: `POST /api/extensions/agent/transcribe`
- **Conversation route**: `/dashboard/extensions/agent/chat/[conversationId]`
- **Performance route**: `/dashboard/extensions/agent/performance` (admin only)
- **Alternative dashboard view**: `src/dashboard-view.tsx` (`User.dashboardView`
  = `"dashboard"` | `"agent"`)
- **Required host environment variables**: `AGENT_GATEWAY_URL`,
  `AGENT_GATEWAY_TOKEN`, `AGENT_KEYS_PUBLIC_KEY`
- **Optional host environment variable**: `AGENT_LANGFUSE_UI_URL` (adds links to
  Langfuse details; credentials and provider content stay in the gateway)

Within a major version, RapidAuth only adds plugin extension points without
breaking existing ones. Keep `coreRange.since` at the minimum RapidAuth release
that supplies every extension point used by this plugin (`2.13.0`: agent
action descriptors, alternative dashboard views, the Monitor and user
navigation reads and the exported security pieces) and `coreRange.before` at
`3.0.0`.

## Contract v1 with `CodeLab614/rapidauth-agent-gateway`

This plugin communicates over HTTP with the companion service
[`CodeLab614/rapidauth-agent-gateway`](https://github.com/CodeLab614/rapidauth-agent-gateway).
Both repositories must keep Contract v1 strictly aligned.

### Strict security boundaries

- **`AGENT_KEYS_PRIVATE_KEY` NEVER enters this repository** (not in code, tests,
  env declarations, scripts, or docs examples for RapidAuth). Only the companion
  gateway holds the private decryption key.
- **AI provider SDKs NEVER enter this repository** (no Anthropic, OpenAI,
  Google, or OpenRouter SDK packages or direct provider HTTP calls). All
  outbound provider traffic goes exclusively through `rapidauth-agent-gateway`.
- **Never log or return secrets to the client**: Plaintext API keys, encrypted
  ciphertexts (`encryptedKey`), and `AGENT_GATEWAY_TOKEN` must never appear in
  logs, server action return values, error messages, or client props. Only
  sanitized metadata (`last4`, `keyFingerprint`, `provider`, `defaultModel`,
  `defaultModelName`) may reach client components.
- **Strict `sensitive.input` exclusion**: Any action descriptor in
  `getActionCatalog(role)` that declares `sensitive.input` fields is excluded
  from the tool catalog exposed to the gateway and cannot be invoked through the
  agent, ensuring passwords and other sensitive inputs never enter chat history
  or leave RapidAuth.
- **Strict `sensitive.output` isolation**: Any field listed in
  `descriptor.sensitive.output` (such as `temporaryPassword`) is extracted and
  stripped from the action result before the tool response is sent back to the
  gateway or persisted in `AgentMessage`. Extracted values are delivered only to
  the browser (via the `sensitive-output` SSE event or the direct confirmation
  action response) for one-time Copy/Dismiss display.

### Encryption & canonical `keyFingerprint`

- **Algorithm**: **RSA-OAEP with SHA-256** (`RSA_PKCS1_OAEP_PADDING`,
  `oaepHash: 'sha256'`) using the 2048-bit RSA public key in
  `AGENT_KEYS_PUBLIC_KEY`. Ciphertext is encoded as standard base64
  (`encryptedKey`).
- **Plaintext key constraints**: Non-empty, no whitespace, maximum `400`
  characters.
- **PEM normalization**: Literal `\n` and `\r\n` escape sequences from `.env`
  files are normalized to Unix newlines before parsing.
- **Canonical `keyFingerprint`**: Export the validated RSA public key as
  canonical **SPKI DER** (`key.export({ type: 'spki', format: 'der' })`) and
  compute its lowercase 64-character **SHA-256 hex digest**. This guarantees a
  byte-for-byte match with the gateway regardless of PEM formatting or line
  endings without exposing key material.

### Transport & authentication

- **Transport security**: `AGENT_GATEWAY_URL` must use `https://` for all remote
  hosts. Plain `http://` is accepted **only** for `localhost`, `127.0.0.1`, and
  `host.docker.internal`. Embedded credentials (`user:pass@`), query strings
  (`?`), and URL fragments (`#`) are rejected.
- **Authentication**: Protected gateway endpoints require
  `Authorization: Bearer <AGENT_GATEWAY_TOKEN>` (minimum `16` characters after
  trimming; verified with constant-time comparison on the gateway).

### Closed enums

- **Providers** (`AGENT_PROVIDERS`): `anthropic | openai | google | openrouter`
- **Gateway error codes** (`GATEWAY_ERROR_CODES`):
  `INVALID_REQUEST | UNAUTHORIZED | DECRYPT_FAILED | INVALID_KEY | PROVIDER_UNAVAILABLE`

### Endpoints

- `GET /v1/health` (public, no Bearer token):
  - Response `200`: `{ ok: true, version, keyFingerprint }`
  - Used to check gateway reachability and detect public/private key mismatch.
- `POST /v1/keys/test` (Bearer-protected):
  - Request body: `{ provider, encryptedKey }`
  - Success `200`: `{ ok: true, models: [{ id, name }] }`
  - Error: `{ ok: false, code, message }`
- `POST /v1/chat/stream` (Bearer-protected):
  - Request body: `{ provider, encryptedKey, model, system?, systemContext?, messages, tools? }`
    - Plugin `0.10.0` sends `system` and `systemContext` separately when the
      gateway is `0.7.0` or later; with older gateways it sends one combined
      `system` string for compatibility.
    - `messages`: ordered array of `{ role: "user", content }`,
      `{ role: "assistant", content, toolCalls?: [{ toolCallId, toolName, input }] }`,
      and `{ role: "tool", toolCallId, toolName, result }` entries.
    - `tools` (optional): callable definitions `{ name, description, inputSchema }`
      built from RapidAuth's `getActionCatalog(role)` across core and installed
      plugins (`effect: "read"` and `effect: "write"`), excluding any descriptor
      with `sensitive.input`.
  - Pre-stream JSON errors (before SSE headers): `400` `INVALID_REQUEST`,
    `401` `UNAUTHORIZED`, `422` `DECRYPT_FAILED`.
  - Streaming response `200` (`Content-Type: text/event-stream; charset=utf-8`),
    emitting `event: <type>\ndata: <json>\n\n` frames:
    - `text-delta`: `{ delta }`
    - `tool-call`: `{ toolCallId, toolName, input }`
    - `finish`: `{ finishReason: "stop" | "tool-calls" | "length" | "other", usage: { inputTokens, outputTokens } }`
    - `error`: `{ code, message }` (sanitized in `streamChatWithGateway` so
      bearer tokens and ciphertexts never leak)
  - Guided action loop in RapidAuth (`src/api/chat.ts`): when the gateway emits
    `tool-call` events, RapidAuth validates inputs with each descriptor's Zod
    schema. If `needsConfirmation(descriptor)` is true, RapidAuth persists an
    `AgentPendingAction` row (15-minute expiration), emits a
    `confirmation-required` browser SSE event, and feeds a pending status back
    to the model without executing the mutation. Otherwise RapidAuth executes
    the descriptor, extracts and strips `descriptor.sensitive.output` fields
    (emitting a browser-only `sensitive-output` SSE event when present), appends
    sanitized `assistant` and `tool` messages, and re-invokes
    `POST /v1/chat/stream` for up to `5` rounds (`MAX_TOOL_ROUNDS`).

### Browser SSE events (`POST /api/extensions/agent/chat`)

In addition to `conversation`, `text-delta`, `tool-status`, `error`, and `done`,
the browser stream emits two guided-action events parsed by
[`src/chat/parse-chat-sse.ts`](src/chat/parse-chat-sse.ts):

- `confirmation-required`:
  `{ pendingActionId, toolCallId, actionName, input, expiresAt }` — renders an
  inline confirmation card that resolves directly via
  `resolvePendingActionAction` (`confirm` or `cancel`) without an extra AI turn.
- `sensitive-output`: `{ toolCallId, actionName, items: [{ key, value }] }` —
  delivers stripped `sensitive.output` values directly to the browser for
  one-time Copy/Dismiss display without ever sending them to the gateway or
  storing them in `AgentMessage`.

## Roadmap

1. **Piece 1 (`0.1.0` — completed)**: Encrypted per-user AI provider keys
   (`AgentProviderKey`, `AgentKeyTrial`), gateway health and key verification
   over Contract v1, and dashboard management UI at
   `/dashboard/extensions/agent`.
2. **Piece 2 (`0.2.0` — completed)**: `agent` alternative dashboard view
   (`dashboardView`), conversation history persistence (`AgentConversation`,
   `AgentMessage`), and read-only streaming chat via `POST /v1/chat/stream` and
   `POST /api/extensions/agent/chat`.
3. **Piece 3 (`0.3.0` — completed)**: Full action catalog (`read` + `write`,
   excluding `sensitive.input`), explicit user confirmation cards backed by
   `AgentPendingAction` (15-minute expiration, direct server-action resolution),
   and browser-only `sensitive.output` isolation.
4. **Piece 4 (`0.4.0` — completed)**: Browser-native voice dictation input
   (Web Speech API, automatic `es-ES` / `en-US` locale matching, live interim
   transcription, automatic stop on send/switch/unmount, and localized
   permission/device error notices) with zero extra dependencies or audio
   servers.
5. **`0.5.0`**: The agent view replaces the main sidebar with a conversations
   `AppSidebar` (one route per conversation) next to RapidAuth's `Header`, and
   requires a connected provider key; provider, model and reasoning are chosen
   in the chat. Dictation replaces the Web Speech API (it failed in
   Electron-based browsers, Arc and Brave) with microphone capture sent to
   `POST /api/extensions/agent/transcribe`, which uses the user's audio-capable
   key (OpenAI → Google → OpenRouter; never Anthropic) or the gateway's local
   Whisper (`rapidauth-agent-gateway` `0.3.0` or later).
6. **`0.6.0`**: Parity with the dashboard from the chat. "Open X" answers with
   X's data in the conversation (the agent never navigates). Secure cards
   (`ui_*` tools → `secure-card` SSE event) render RapidAuth's own pieces in the
   chat for enabling or disabling two-step verification, changing the password,
   uploading the avatar and deleting the account, so passwords, codes and files
   never reach the model. Tool pills and confirmations show readable action
   names. Requires RapidAuth `2.13.0` (new Monitor and user navigation reads and
   the exported security pieces).
7. **`0.6.1`**: Secure cards follow the account's live state. Each chat turn
   reads whether two-step verification is on and whether the account has a
   password, offers only the cards that apply, tells the model that state, and
   opens a card only when the latest message asks for it, so a finished 2FA
   setup is never reopened.
8. **`0.7.0`**: Dictation streams short PCM16 chunks to a live session on
   `rapidauth-agent-gateway` `0.4.0` or later. The composer previews closed and
   provisional phrases while recording; unsupported gateways and start-time
   network failures fall back to the existing full-recording transcription.
9. **`0.8.0`**: Adds content-free Langfuse turn telemetry and 👍/👎 feedback for
   assistant messages. Feedback appears only when the gateway reports version
   `0.5.0` or later; Langfuse credentials and provider content stay in the
   gateway.
10. **`0.9.0`**: Adds an admin-only performance page using aggregate telemetry
    from gateway `0.6.0` or later. Review questions show chat text and feedback
    comments only for conversations owned by the signed-in admin.
11. **`0.9.1`**: Matches the performance overview and chart to the Monitor, and
    formats all displayed measurements with RapidAuth's localized formatters.
12. **`0.10.0`**: Sends fixed instructions as `system` and per-user instructions
    as `systemContext` when the gateway is `0.7.0` or later. With older gateways,
    it sends the same instructions as one `system` string. The `finish.usage`
    parser accepts optional `cacheWriteTokens`; the performance report continues
    to show cached-read share and the gateway-reported average cost per turn.

## Code & quality standards

All code in this plugin is installed directly into a RapidAuth host under
`plugins/agent/` and must pass the host's quality gates with zero errors and
zero warnings:

- Write all code, identifiers, kebab-case file names, comments, and JSDoc in
  English.
- Add a concise JSDoc (`/** ... */`) on every exported component, function, and
  hook, and a `//` comment above every constant and type/interface.
- Keep one responsibility per file and stay well under `500` lines of code per
  file (excluding blank lines and comments).
- Never use `any` or leave unused imports; follow RapidAuth's ESLint 9 +
  Airbnb + Prettier rules (`singleQuote: true`, `trailingComma: 'all'`,
  `printWidth: 100`, `semi: true`).
- Put every user-facing UI string in both `messages/en.json` and
  `messages/es.json` with identical keys, loaded through `src/messages.ts`.
- Pair every executable `.ts` / `.tsx` file with a sibling `.test.ts` /
  `.test.tsx` Vitest file aiming for 100% coverage.
- Keep session and account-status checks inside every exported server action and
  API route handler (never rely only on page-level redirects).

## Verify from a RapidAuth host

Always validate changes by installing this plugin into a disposable RapidAuth
checkout (`>=2.13.0 <3.0.0`) following the
[local host test procedure](README.md#test-from-a-rapidauth-host):

- Run `bun run plugin:install agent@0.10.0 --dry-run` and
  `bun run plugin:install agent@0.10.0` (and `bun run plugin:update agent@0.10.0`
  from `0.3.0` when verifying upgrade paths).
- Run `bunx prisma validate`, `bunx prisma generate`, `bun run test plugins/agent`,
  `bun run typecheck`, `bun run lint`, `bun run i18n:validate`,
  `bun run lists:validate`, and `bun run tests:check`.
- Verify live interoperability against a running `rapidauth-agent-gateway`
  (`0.6.0` or later for the performance report) instance (fingerprint match, `GET /v1/health`, RSA-OAEP
  decryption via `POST /v1/keys/test` and `POST /v1/chat/stream`, plus negative
  auth and key-mismatch controls).
- For Prisma changes, verify `bun run db:deploy` on an empty PostgreSQL database
  and on an existing database with the previous schema when an upgrade path
  exists.

## Provide a live RapidAuth preview

For each plugin milestone ready for developer review, prepare a working local
RapidAuth checkout with that exact plugin revision installed through the host's
plugin CLI and connected to a local `rapidauth-agent-gateway`. Follow
[the live review procedure](docs/vista-local.md), verify the contributed route
after signing in as the intended test role, and shut down any temporary
processes before handing off the preview.

## Keep shared templates current

When plugin work reveals a reusable installer, host hook, or template
improvement, contribute it back to
[`CodeLab614/rapidauth-plugin-template`](https://github.com/CodeLab614/rapidauth-plugin-template)
or [`CodeLab614/rapidauth`](https://github.com/CodeLab614/rapidauth) as
appropriate. Keep agent-specific behavior inside this repository.
