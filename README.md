# RapidAuth AI Agent plugin

An official RapidAuth plugin that lets signed-in users connect their own AI
provider API keys (Anthropic, OpenAI, Google, and OpenRouter), verify them
through [`CodeLab614/rapidauth-agent-gateway`](https://github.com/CodeLab614/rapidauth-agent-gateway),
switch between the standard dashboard and a conversational AI Agent dashboard
view, dictate messages with the microphone, and run streaming chat
backed by persisted conversation history and guided RapidAuth actions (reads and
confirmed writes) in English and Spanish.

## What `0.8.0` contributes

Version `0.8.0` keeps the RapidAuth `>=2.13.0 <3.0.0` compatibility range and
adds optional Langfuse telemetry through `rapidauth-agent-gateway` `0.5.0` or
later, with Langfuse configured in that gateway; without Langfuse, telemetry is
discarded silently. It measures model timing and token usage, tool duration and
outcomes, confirmation decisions, turn summaries, and gateway-side dictation
metrics. The plugin's telemetry events contain identifiers, hashes, timings,
outcomes, token counts, and ratings, never chat prompts, assistant responses,
tool inputs, tool outputs, or audio. A comment typed explicitly with 👎 is sent
as part of that feedback score. Thumbs-up and thumbs-down controls appear under
assistant answers with a telemetry turn id when the gateway health response
reports version `0.5.0` or later.

## What `0.9.1` contributes

Version `0.9.1` aligns the performance page with the RapidAuth Monitor and
formats its measurements, diagnostics, review reasons, goals, and chart axes
with the app's localized formatters.

## What `0.10.0` contributes

Version `0.10.0` sends the fixed instructions in `system` and the per-user
context in `systemContext` when connected to `rapidauth-agent-gateway` `0.7.0`
or later. With older gateway versions, it sends those same instructions together
in one `system` string. Chat usage parsing also preserves the optional
`cacheWriteTokens` counter reported by gateway `0.7.0` or later. The performance
report measures cached-read tokens as a share of input tokens and uses the
gateway's reported cache-adjusted cost per turn.

## What `0.9.0` introduced

Version `0.9.0` adds an admin-only performance page at
`/dashboard/extensions/agent/performance`. It shows goals, daily changes,
plain-language suggestions, and questions worth reviewing. Chat text and
negative-feedback comments are shown only for conversations owned by the
signed-in admin; other people’s rows show only a reason and date. The report
uses aggregate data returned by `rapidauth-agent-gateway` `0.6.0` or later.
Langfuse credentials and provider content stay in the gateway. Set the optional
`AGENT_LANGFUSE_UI_URL` on the RapidAuth host to add links to Langfuse details.

## What `0.7.0` contributes

Version `0.7.0` targets RapidAuth `>=2.13.0 <3.0.0` (`coreRange.since: "2.13.0"`,
`coreRange.before: "3.0.0"`) and installs under `plugins/agent/`.

Version `0.7.0` adds live dictation and keeps the same RapidAuth compatibility
range and install path.

- **Dashboard page and navigation**: Mounts the provider keys and view settings
  screen at `/dashboard/extensions/agent` with the navigation entry **AI Agent**
  (English) / **Agente de IA** (Spanish), including a view toggle to switch
  between the standard dashboard and the agent view.
- **Alternative dashboard view (`dashboardView`)**: Contributes
  [`src/dashboard-view.tsx`](src/dashboard-view.tsx) backed by
  `User.dashboardView` (`"dashboard"` | `"agent"`). When `"agent"` is active,
  the whole layout changes: the main dashboard sidebar is replaced by a
  conversations sidebar built with RapidAuth's own `AppSidebar` pieces (brand
  and collapse button, **New chat**, one `AppSidebarItem` per conversation,
  provider keys and the theme selector), next to RapidAuth's `Header`
  (breadcrumb, Go to, account menu) and `CommandPalette`. Each conversation has
  its own route, `/dashboard/extensions/agent/chat/[conversationId]`, so the
  sidebar marks it and the link can be reloaded or shared. The chat shows a
  `PageHeader`, one model and reasoning picker in the composer (Popover +
  Command + Segmented; models in the CLI order, latest of each family first), microphone dictation, inline action
  confirmation cards, one-time sensitive output banners, a delete action and a
  header action to return to the classic dashboard. The agent replies in the
  language saved on the user's profile (`User.locale`). The view can
  only be activated once at least one provider key is connected.
- **Secure cards in the chat**: Saying "turn on two-step verification" (or
  turning it off, changing the password, uploading the avatar or deleting the
  account) makes the agent open RapidAuth's own form inside the conversation
  (`PasswordStepForm`, `QRCodeStep`, `VerifyCodeForm`, `BackupCodesStep`,
  `Disable2FAForm`, `ChangePasswordForm`, `AvatarRow`, `AccountDeletionForm`).
  The values go from the browser to the core server actions; the model only
  learns that the card opened. Each turn the chat reads the account's live
  security state and only offers the cards that apply (enable 2FA while it is
  off, disable it while it is on, change the password only with a password),
  and the agent opens a card only when the latest message asks for it.
- **Data in the chat, never navigation**: asking to open or show a section
  (users, Monitor, activity…) answers with its data as Markdown tables or lists,
  using the core read actions, including the Monitor and user navigation reads
  added in RapidAuth `2.13.0`.
- **Animated view switch**: Switching between the classic dashboard and the
  agent view shows a full-screen transition of about five seconds: a GSAP-driven
  blueprint of the target layout assembles itself (violet outlines, layered
  surfaces, scan line, details), with a progress bar and a five-step checklist.
  The view changes underneath and the overlay fades out once it is painted;
  reduced motion shortens it to 1.2 seconds without animation.
- **Microphone dictation**: The composer's microphone records audio with
  `getUserMedia` and an `AudioWorklet` (16 kHz mono PCM16, up to 120 s), skips
  silent recordings, and sends the audio to `POST /api/extensions/agent/transcribe`
  ([`src/api/transcribe.ts`](src/api/transcribe.ts)). The route checks the
  session and picks the transcription key on the server: the provider selected
  in the chat when it can hear audio, otherwise the first saved key in the order
  OpenAI → Google → OpenRouter (Anthropic has no audio input). It forwards the
  audio to `POST /v1/audio/transcriptions` on the gateway, which falls back to
  its local Whisper model and detects English or Spanish when no key can be
  used. A tooltip on the microphone tells which engine transcribes. It works in
  any browser with microphone access, including Electron-based browsers, Arc
  and Brave.
- **Live microphone dictation**: With `rapidauth-agent-gateway` `0.4.0` or
  later, the composer sends short PCM16 chunks during recording and previews
  closed phrases plus the current provisional phrase. The text field is
  read-only while recording, then returns to editable with the final transcript.
  If live dictation is unavailable or the network fails before a session starts,
  it automatically uses the existing full-recording path with the selected
  provider key or gateway-local Whisper.
- **Full action catalog (`read` + `write`) with strict `sensitive.input`
  filtering**: Contributes `POST /api/extensions/agent/chat`
  ([`src/api/chat.ts`](src/api/chat.ts)), which authenticates the user and role,
  persists messages, and streams responses from `POST /v1/chat/stream` on
  `rapidauth-agent-gateway` (`0.3.0` or later). RapidAuth builds the tool
  catalog from `getActionCatalog(role)` across RapidAuth core and any installed
  plugins (both `effect: "read"` and `effect: "write"`), automatically excluding
  any descriptor that declares `sensitive.input` so passwords or other sensitive
  inputs never pass through chat history or the gateway.
- **Explicit confirmation flow (`needsConfirmation`)**: Whenever a model-requested
  action matches `needsConfirmation(descriptor)`, RapidAuth does not execute it
  during the chat stream. Instead, it persists an `AgentPendingAction` row with a
  15-minute expiration (`PENDING_ACTION_TTL_MS`), emits a `confirmation-required`
  SSE event to the browser, and renders an inline confirmation card. Confirming
  or cancelling resolves directly via `resolvePendingActionAction`
  ([`src/actions/pending-actions.ts`](src/actions/pending-actions.ts)) without
  an extra AI turn, re-verifying session ownership and current catalog role
  before executing.
- **Browser-only `sensitive.output` isolation**: Whenever an executed action
  returns fields declared in `descriptor.sensitive.output` (for example,
  `temporaryPassword`), RapidAuth extracts and strips them before returning the
  tool result to the gateway or persisting `AgentMessage` records. Sensitive
  outputs are delivered only to the browser (via the `sensitive-output` SSE event
  or the confirmation action response) and displayed once in a banner with
  **Copy** and **Dismiss** controls.
- **Localized message catalogs**: [`messages/en.json`](messages/en.json) and
  [`messages/es.json`](messages/es.json) with identical key structures accessed
  through [`src/messages.ts`](src/messages.ts).
- **Prisma schema and migrations**:
  - From `0.1.0` (preserved): `AgentProviderKey` (`agent_provider_key`) and
    `AgentKeyTrial` (`agent_key_trial`) linked to `User` with cascade delete,
    with
    [`prisma/migrations/20261129000000_agent_provider_keys/migration.sql`](prisma/migrations/20261129000000_agent_provider_keys/migration.sql).
  - From `0.2.0` (preserved): `User.dashboardView` (`@default("dashboard")`),
    `AgentConversation` (`agent_conversation`), and `AgentMessage`
    (`agent_message`) linked to `User` with cascade delete, with
    [`prisma/migrations/20261129010000_agent_chat_and_view/migration.sql`](prisma/migrations/20261129010000_agent_chat_and_view/migration.sql).
  - From `0.3.0` (preserved): `AgentPendingAction` (`agent_pending_action`)
    linked to `User` and `AgentConversation` with cascade delete, with
    [`prisma/migrations/20261129020000_agent_pending_actions/migration.sql`](prisma/migrations/20261129020000_agent_pending_actions/migration.sql).
- **Host environment variables**: Declares `AGENT_GATEWAY_URL`,
  `AGENT_GATEWAY_TOKEN`, and `AGENT_KEYS_PUBLIC_KEY` in [`plugin.json`](plugin.json).

## Security boundary & environment variables

Provider API keys are protected with asymmetric encryption (**RSA-OAEP with
SHA-256**) across two separate runtimes:

| Variable                 | Where it lives           | Purpose                                                                                                                                                       |
| ------------------------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AGENT_GATEWAY_URL`      | RapidAuth host           | Base URL of `rapidauth-agent-gateway` (`https://...` in production; `http://` is only accepted for `localhost`, `127.0.0.1`, and `host.docker.internal`).     |
| `AGENT_GATEWAY_TOKEN`    | RapidAuth host + gateway | Shared bearer token (at least 16 characters after trimming) sent as `Authorization: Bearer <token>`.                                                          |
| `AGENT_KEYS_PUBLIC_KEY`  | RapidAuth host           | 2048-bit RSA public key in SPKI PEM format used by RapidAuth to encrypt user API keys before storing ciphertext and to verify the gateway's `keyFingerprint`. |
| `AGENT_LANGFUSE_UI_URL`  | RapidAuth host           | Optional base URL for links to Langfuse details. It must use HTTP or HTTPS and have no embedded credentials.                                                  |
| `AGENT_KEYS_PRIVATE_KEY` | **Gateway only**         | Matching 2048-bit RSA private key kept strictly inside `CodeLab614/rapidauth-agent-gateway`.                                                                  |

**Why `AGENT_KEYS_PRIVATE_KEY` never enters RapidAuth:** RapidAuth only holds
the public key (`AGENT_KEYS_PUBLIC_KEY`), so it can encrypt keys and store
ciphertext in PostgreSQL, but it can never decrypt stored provider keys.
Compromising the web app or database alone does not expose user API keys. All
decryption and outbound calls to AI providers happen inside the standalone
gateway process, which never logs, persists, or returns plaintext keys.

## Install and configure with `rapidauth-agent-gateway`

### 1. Start the companion gateway

Clone [`CodeLab614/rapidauth-agent-gateway`](https://github.com/CodeLab614/rapidauth-agent-gateway)
(`0.2.0` or later for `POST /v1/chat/stream`) and generate a matching 2048-bit
RSA keypair, canonical `keyFingerprint`, and shared bearer token:

```bash
bun install
bun run keys:generate
```

The script prints two `.env` blocks: one for `rapidauth-agent-gateway`
(`AGENT_GATEWAY_TOKEN` and `AGENT_KEYS_PRIVATE_KEY`) and one for your RapidAuth
host (`AGENT_GATEWAY_URL`, `AGENT_GATEWAY_TOKEN`, and `AGENT_KEYS_PUBLIC_KEY`).

#### Local development

Copy the gateway block into the gateway's `.env` file, then start the service
with either Bun or Docker Compose:

```bash
# Option A: Bun watch mode (listens on http://localhost:4100 by default)
bun run dev

# Option B: Docker Compose
docker compose up --build -d
```

Confirm the gateway is healthy and inspect its reported version and
`keyFingerprint`:

```bash
curl http://127.0.0.1:4100/v1/health
```

#### Production deployment

Deploy `rapidauth-agent-gateway` as an isolated service (Docker image or Node.js
24 LTS bundle) behind a TLS-terminating reverse proxy or platform edge so
RapidAuth reaches it over **HTTPS** (for example
`https://agent-gateway.example.com`). Never use plain `http://` for remote
hosts — `rapidauth-plugin-agent` rejects non-HTTPS URLs outside `localhost`,
`127.0.0.1`, and `host.docker.internal`. Keep `AGENT_KEYS_PRIVATE_KEY` in the
gateway's secret store only.

### 2. Install `rapidauth-plugin-agent` in RapidAuth

From your RapidAuth project (compatible with `>=2.13.0 <3.0.0`), preview the
installation, apply it, install dependencies, and deploy the Prisma migrations:

```bash
bun run plugin:install agent@0.10.0 --dry-run
bun run plugin:install agent@0.10.0
bun install
bun run db:deploy
```

Add the companion `.env` block printed by `bun run keys:generate` to your
RapidAuth host environment:

```env
AGENT_GATEWAY_URL="http://localhost:4100"
AGENT_GATEWAY_TOKEN="<matching-token>"
AGENT_KEYS_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----"
```

Sign in to RapidAuth and open **AI Agent** (`/dashboard/extensions/agent`) to
confirm the gateway status banner reports a matching encryption key, test and
save a provider API key with a default model, and switch to the **AI Agent**
dashboard view to start a conversation.

## Source files

| File                                                                                                                                           | Purpose                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| [`plugin.json`](plugin.json)                                                                                                                   | Plugin ID (`agent`), version (`0.10.0`), `coreRange`, required env vars, and contributions                                                      |
| [`src/performance-page.tsx`](src/performance-page.tsx)                                                                                         | Admin-only performance page at `/dashboard/extensions/agent/performance`                                                                        |
| [`src/actions/read-performance.ts`](src/actions/read-performance.ts)                                                                           | Reads gateway totals and filters review questions to conversations owned by the admin                                                           |
| [`src/page.tsx`](src/page.tsx)                                                                                                                 | Server Component mounted at `/dashboard/extensions/agent` (provider keys and dashboard view toggle)                                             |
| [`src/dashboard-view.tsx`](src/dashboard-view.tsx)                                                                                             | Alternative `dashboardView` contribution backed by `User.dashboardView` (`"dashboard"` \| `"agent"`)                                            |
| [`src/api/chat.ts`](src/api/chat.ts)                                                                                                           | Streaming `POST /api/extensions/agent/chat` route handler with full action loop, confirmation staging, sensitive output isolation, and storage  |
| [`src/messages.ts`](src/messages.ts)                                                                                                           | Typed loader for English and Spanish plugin message catalogs                                                                                    |
| [`messages/en.json`](messages/en.json) and [`messages/es.json`](messages/es.json)                                                              | Localized UI, navigation, chat workspace, confirmation card, sensitive output, status, and error copy                                           |
| [`src/gateway/contract.ts`](src/gateway/contract.ts)                                                                                           | Closed provider enum, error codes, and Zod schemas for gateway Contract v1                                                                      |
| [`src/gateway/config.ts`](src/gateway/config.ts)                                                                                               | Environment variable validation, HTTPS enforcement, and public key fingerprint derivation                                                       |
| [`src/gateway/crypto.ts`](src/gateway/crypto.ts)                                                                                               | PEM normalization, canonical SPKI DER SHA-256 fingerprint, and RSA-OAEP SHA-256 encryption                                                      |
| [`src/gateway/client.ts`](src/gateway/client.ts)                                                                                               | Typed HTTP client for `GET /v1/health`, `POST /v1/keys/test` and `POST /v1/audio/transcriptions`                                                |
| [`src/gateway/chat-stream.ts`](src/gateway/chat-stream.ts)                                                                                     | Typed SSE client for `POST /v1/chat/stream` with secret redaction and chunked frame parsing                                                     |
| [`src/chat/action-tools.ts`](src/chat/action-tools.ts)                                                                                         | Full `getActionCatalog(role)` filtering (excludes `sensitive.input`), `needsConfirmation` gating, `sensitive.output` extraction, and runner     |
| [`src/chat/read-only-tools.ts`](src/chat/read-only-tools.ts)                                                                                   | Read-only `getActionCatalog(role)` helpers and recursive `sensitive.output` key stripping                                                       |
| [`src/chat/system-prompt.ts`](src/chat/system-prompt.ts)                                                                                       | Localized system prompt builder parameterized by user role and locale for guided read and confirmed write actions                               |
| [`src/chat/read-workspace-state.ts`](src/chat/read-workspace-state.ts)                                                                         | Server-side loader for workspace state (dashboard view, gateway readiness, saved keys, recent conversations, pending actions)                   |
| [`src/chat/parse-chat-sse.ts`](src/chat/parse-chat-sse.ts)                                                                                     | Client-side SSE parser for `/api/extensions/agent/chat` streams (including `confirmation-required` and `sensitive-output`)                      |
| [`src/chat/map-chat-error.ts`](src/chat/map-chat-error.ts)                                                                                     | Maps structured chat and gateway error codes to localized UI copy                                                                               |
| [`src/chat/audio/`](src/chat/audio/)                                                                                                           | Microphone capture (`AudioWorklet`), 16 kHz downsampling, PCM16 base64 encoding, level metering, error mapping, and transcription key selection |
| [`src/keys/read-provider-keys.ts`](src/keys/read-provider-keys.ts)                                                                             | Server-side page state loader combining gateway health, dashboard view preference, and sanitized saved keys                                     |
| [`src/actions/provider-keys.ts`](src/actions/provider-keys.ts)                                                                                 | Server actions to test, save, refresh models, update default model, and remove provider keys                                                    |
| [`src/actions/conversations.ts`](src/actions/conversations.ts)                                                                                 | Server actions to toggle `User.dashboardView` and list, load, or delete user-owned conversations                                                |
| [`src/actions/pending-actions.ts`](src/actions/pending-actions.ts)                                                                             | Server action (`resolvePendingActionAction`) to atomically confirm or cancel pending actions without an extra AI turn                           |
| [`src/actions/shared.ts`](src/actions/shared.ts)                                                                                               | Shared session checks, error mapping, and trial helpers for server actions                                                                      |
| [`src/components/agent-workspace/hooks/use-audio-dictation.ts`](src/components/agent-workspace/hooks/use-audio-dictation.ts)                   | Client hook for the recording lifecycle, level and timer, silence guard, transcription request, and microphone cleanup                          |
| [`src/api/transcribe.ts`](src/api/transcribe.ts)                                                                                               | `POST /api/extensions/agent/transcribe`: session checks, payload limits, server-side key selection, and gateway forwarding                      |
| [`src/components/agent-workspace/voice-dictation-button.tsx`](src/components/agent-workspace/voice-dictation-button.tsx)                       | Composer microphone button with level ring, timer, transcribing state, engine tooltip, and localized errors                                     |
| [`src/components/`](src/components/)                                                                                                           | Client UI for provider keys, view toggle, and `agent-workspace/` (chat shell, sidebar, inline confirmation cards, and sensitive output banners) |
| [`prisma/schema.prisma`](prisma/schema.prisma)                                                                                                 | Prisma models `AgentProviderKey`, `AgentKeyTrial`, `AgentConversation`, `AgentMessage`, and `AgentPendingAction`                                |
| [`prisma/migrations/20261129000000_agent_provider_keys/migration.sql`](prisma/migrations/20261129000000_agent_provider_keys/migration.sql)     | Initial PostgreSQL migration (`0.1.0`) for provider keys and temporary verification trials                                                      |
| [`prisma/migrations/20261129010000_agent_chat_and_view/migration.sql`](prisma/migrations/20261129010000_agent_chat_and_view/migration.sql)     | PostgreSQL migration (`0.2.0`) adding `User.dashboardView`, `agent_conversation`, and `agent_message`                                           |
| [`prisma/migrations/20261129020000_agent_pending_actions/migration.sql`](prisma/migrations/20261129020000_agent_pending_actions/migration.sql) | PostgreSQL migration (`0.3.0`) adding `agent_pending_action` for explicit user confirmations                                                    |

## Test from a RapidAuth host

Use a disposable plugin clone and a compatible RapidAuth checkout (`>=2.13.0
<3.0.0`). See the RapidAuth plugin development guide for full host setup and
publishing details:
[English](https://github.com/CodeLab614/rapidauth/blob/main/docs/en/21-plugin-development.md) ·
[Español](https://github.com/CodeLab614/rapidauth/blob/main/docs/es/21-desarrollo-de-plugins.md).

1. Commit the revision you want to test and tag that commit locally in the
   disposable plugin clone using the version declared in `plugin.json`.

   ```bash
   git tag v0.10.0
   git show v0.10.0:plugin.json
   ```

2. In the disposable RapidAuth checkout, add `"agent"` to
   `scripts/plugins/official-sources.json` pointing to the absolute `file://`
   URL of the tagged clone while keeping the other catalog entries. For example:
   `"agent": "file:///absolute/path/to/rapidauth-plugin-agent-clone"`.

3. From that checkout, preview and apply the installation, then run the plugin
   and host checks:

   ```bash
   bun run plugin:install agent@0.10.0 --dry-run
   bun run plugin:install agent@0.10.0
   bun install
   bunx prisma validate
   bunx prisma generate
   bun run test plugins/agent
   bun run typecheck
   bun run lint
   bun run i18n:validate
   bun run lists:validate
   bun run tests:check
   ```

4. Check the installed version and commit in `.setup/plugins.lock.json`. Point
   the host at a disposable PostgreSQL database, run `bun run db:deploy`, set
   `AGENT_GATEWAY_URL`, `AGENT_GATEWAY_TOKEN`, and `AGENT_KEYS_PUBLIC_KEY` to a
   running local `rapidauth-agent-gateway` (`0.3.0` or later), and open
   `/dashboard/extensions/agent` with a test account.

Some host tests exercise a pristine template and assume the plugin registry is
empty. If those tests fail in the installed checkout, compare the same tests on
a clean checkout of the same host commit and record the result alongside the
plugin-specific checks.

## Review the plugin live

For developer review, use a prepared local RapidAuth checkout with the current
plugin revision installed alongside a local `rapidauth-agent-gateway`. Run the
supplied start command in your terminal and open `/dashboard/extensions/agent`.
The handoff includes a test account and role, a first interaction to try, and
the path to the installed code under `plugins/agent/`.

The walkthrough covers unpublished revisions, isolated databases, and what the
developer needs to start and stop a live preview:
[Ver un plugin en RapidAuth en local](docs/vista-local.md).
