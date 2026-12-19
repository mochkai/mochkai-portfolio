# mochkai-portfolio

A personal portfolio built with Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind 4 and zod. Content is stored as JSON, validated at load time, and also exposed through a small read-only JSON API that other projects (for example a separate chatbot) can consume.

Repository: https://github.com/mochkai/mochkai-portfolio

## Prerequisites

- Node.js 24 (24.22.3, pinned in `.node-version` and `.nvmrc`). fnm reads either file (switching automatically on `cd` needs fnm's `--use-on-cd` shell setup); nvm users run `nvm use`, which reads `.nvmrc`.
- npm (this project is npm-only; use the committed `package-lock.json`)
- Optional: Docker with Compose 2.24 or newer. On WSL, turn on Docker Desktop's WSL integration.

## Getting started

```bash
npm install
npm run dev      # dev server with hot reload at http://localhost:3000
npm run build    # production build (standalone output)
npm start        # run the standalone server; honours PORT (default 3000)
```

Optionally copy `.env.example` to `.env` first. Every variable is optional.

## Docker

```bash
npm run docker:dev    # dev service with hot reload at http://localhost:3000
npm run docker:prod   # prod profile (standalone build) at http://localhost:3001
npm run docker:down   # stop and remove both
```

- The dev service (`web`) runs `next dev` as the `node` user, with the source bind-mounted. File watching uses polling so it works across the WSL/Windows boundary.
- `docker:dev` passes `--renew-anon-volumes` so the container's `node_modules` and `.next` volumes are recreated from the freshly built image, which makes new dependencies show up after `package.json` changes.
- The prod service builds `Dockerfile` (multi-stage, standalone server, non-root user, `/api/health` healthcheck) and maps container port 3000 to host port 3001.
- Both Dockerfiles pin the base image to `node:24.22.3-alpine3.24`. When upgrading Node, bump these together: `.node-version`, `.nvmrc`, `engines` in `package.json`, the `@types/node` major, the `FROM` lines in `Dockerfile` (both) and `Dockerfile.dev`, the pin comment in `Dockerfile`, and this line.
- Build-time variables: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CHATBOT_URL` and `DATA_SOURCE` are passed as build args, so changing them requires a rebuild (`docker:prod` already uses `--build`). Runtime variables: `CORS_ALLOWED_ORIGINS`, `CONTENT_API_URL` and `CONTENT_API_TOKEN`, read from `.env` when the container starts.

## Scripts

| Script                 | What it does                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| `npm run dev`          | Start the Next.js dev server                                                                |
| `npm run build`        | Production build; `postbuild` copies `public/` and static assets into the standalone output |
| `npm start`            | Run `.next/standalone/server.js` (honours `PORT`)                                           |
| `npm run lint`         | ESLint                                                                                      |
| `npm run typecheck`    | `next typegen` then `tsc --noEmit`                                                          |
| `npm test`             | Vitest unit tests (single run)                                                              |
| `npm run test:watch`   | Vitest in watch mode                                                                        |
| `npm run test:e2e`     | Playwright end-to-end tests                                                                 |
| `npm run format`       | Prettier, write changes                                                                     |
| `npm run format:check` | Prettier, check only                                                                        |
| `npm run docker:dev`   | Docker dev service with hot reload (port 3000)                                              |
| `npm run docker:prod`  | Docker prod profile (port 3001)                                                             |
| `npm run docker:down`  | Stop and remove the Docker services                                                         |

## Environment variables

Copy `.env.example` to `.env`. Values are validated with zod when the server starts. Invalid values log every problem and stop the production server with exit code 1; `next dev` keeps running and shows the error on each request. Empty values count as unset.

| Name                         | Required | Default                 | When    | Description                                                                                                          |
| ---------------------------- | -------- | ----------------------- | ------- | -------------------------------------------------------------------------------------------------------------------- |
| `DATA_SOURCE`                | No       | `json`                  | Build   | Where content comes from. Only `json` is implemented. Pages are prerendered, so set it before building.              |
| `CORS_ALLOWED_ORIGINS`       | No       | empty (no cross-origin) | Runtime | Comma-separated origins allowed to call `/api` from a browser. `*` allows any origin.                                |
| `CONTENT_API_URL`            | No       | unset                   | Runtime | Placeholder for a future remote content source. Unused by the `json` source.                                         |
| `CONTENT_API_TOKEN`          | No       | unset                   | Runtime | Placeholder for a future remote content source. Unused by the `json` source.                                         |
| `RESEND_API_KEY`             | No       | unset                   | Runtime | Resend API key for the `/contact` form. Server-only.                                                                 |
| `CONTACT_TO_EMAIL`           | No       | unset                   | Runtime | Inbox that receives contact messages. Server-only, never rendered.                                                   |
| `CONTACT_TRUSTED_PROXY_HOPS` | No       | `1`                     | Runtime | Proxies in front of the app that append to `X-Forwarded-For` (1 to 10). See "Contact form".                          |
| `CONTACT_FROM_EMAIL`         | No       | unset                   | Runtime | Sender on a Resend-verified domain: `contact@example.com` or `Portfolio <contact@example.com>`.                      |
| `CHAT_AGENT_URL`             | No       | unset (static chatbot)  | Runtime | SSE endpoint of the chatbot agent for `/api/chat`. Unset: the built-in static chatbot answers. Server-only.          |
| `CHAT_AGENT_KEY`             | No       | unset                   | Runtime | Sent to the agent as `Authorization: Bearer <key>`. Server-only, never logged or sent to the browser.                |
| `CHAT_RATE_LIMIT_SALT`       | No       | random per instance     | Runtime | Secret salt (16+ characters) for hashing visitors in the chat rate limit. Set it in production. See "Rate limiting". |
| `CHAT_RATE_LIMIT_STORE`      | No       | `auto`                  | Runtime | Chat rate-limit store: `auto` (Netlify Blobs on Netlify, memory elsewhere), `memory` or `blobs`.                     |
| `NEXT_PUBLIC_SITE_URL`       | No       | `http://localhost:3000` | Build   | Canonical site URL for metadata and Open Graph links. Inlined into the bundle.                                       |
| `NEXT_PUBLIC_CHATBOT_URL`    | No       | unset                   | Build   | URL of a separate chatbot app. Reserved for a future integration; not used yet.                                      |

`CORS_ALLOWED_ORIGINS` entries must be exact origins: `*`, or something like `https://example.com` or `http://localhost:4000`, with no path and no trailing slash. Anything else is rejected at startup.

## Contact form

`/contact` has a message form (name, email, an optional reason, message) that a server action validates with zod (`src/lib/contact/schema.ts`, shared with the browser) and emails to you through [Resend](https://resend.com) as plain text, with `Reply-To` set to the visitor and the subject `Portfolio contact: <name>`. It works without JavaScript too.

Until all three variables are set, the form sends nothing: it logs a notice naming the missing variables (never their values or the visitor's message) and tells the visitor "Messages aren't set up yet". That is the normal state for local development and CI.

To turn it on:

1. Create a Resend account and add your domain under **Domains**. Add the DNS records Resend shows (SPF and DKIM; DMARC recommended) at your DNS provider and wait until the domain is **Verified**.
2. Under **API Keys**, create a key with **Sending access**, limited to that domain if you like.
3. Set the variables where the server runs (`.env` locally, or the host's environment settings). They are read at runtime, so no rebuild is needed; restart the server.

   ```bash
   RESEND_API_KEY=re_xxxxxxxx
   CONTACT_TO_EMAIL=you@your-inbox.com
   CONTACT_FROM_EMAIL="Portfolio <contact@your-verified-domain.com>"
   ```

4. Send yourself a test message from `/contact` and check that replying goes to the visitor's address.

Never prefix these with `NEXT_PUBLIC_`: the recipient address and the API key must stay on the server.

Spam protection:

- A hidden honeypot field. A filled one gets a fake "sent" and nothing is sent.
- Rate limits (`src/lib/contact/limiter.ts`): 5 send attempts per IP per 10 minutes with a token, 2 per IP per 10 minutes without one, and 20 sends per hour in total across every visitor, which protects your inbox and your Resend quota.
- A signed form token for the time between the form appearing and being submitted (`src/lib/contact/form-token.ts`). With JavaScript, the form asks the server for a token after it loads: the time plus an HMAC-SHA256 signature, keyed by a value derived from `RESEND_API_KEY` (no extra secret to set). A submit sooner than 3 seconds is refused. If a token is older than 2 hours or fails verification, nothing is sent, the visitor's text is kept, and the form fetches a fresh token so they can simply send again.

Be clear about what the timing check does: it only stops fast bots that run JavaScript. A submission without a token is allowed by design, because that is what a visitor without JavaScript sends, so a bot can skip the check by leaving the token out; those submissions get the stricter no-token per-IP limit instead. The honeypot, the per-IP limits and the global cap do the real work.

The global cap is a trade-off: it is shared by everyone, so a determined attacker spreading requests over many IPs can use up the 20 sends of an hour. Real visitors then see the honest "Too many messages have been sent recently… try again later" message (never a fake success), and the email address and links in "Reach me directly" keep working. Raise the limit in `limiter.ts`, or move the limits to a shared store, if that ever becomes a problem.

The rate limits live in the server process's memory: they reset on restart and are not shared between instances, so on serverless or multi-instance hosting each instance has its own budget. Use a shared store such as Redis if that ever matters.

The client IP comes from `X-Forwarded-For`, so **the site must run behind a proxy or platform that sets that header** (Vercel does; so do nginx, Caddy and Coolify's Traefik when configured to). Each proxy appends the address it received the request from, so only the right-hand entries can be trusted. The limit uses the entry `CONTACT_TRUSTED_PROXY_HOPS` from the right: keep the default `1` for Vercel or a single reverse proxy, and use `2` if a CDN sits in front of your reverse proxy, and so on. Without the header it falls back to `X-Real-IP`, then to one shared "unknown" budget.

`/contact` is deliberately fully static (no request-time parts). In Next 16.4, a no-JavaScript form post to a partially prerendered page answers with a blank document, so the timing token is fetched by the browser instead of being streamed into the page.

## Chat

`POST /api/chat` (`src/app/api/chat/route.ts`) takes a conversation from the site's own pages and streams the assistant's reply back as server-sent events. It forwards the conversation to the chatbot agent, a separate project, through one adapter module, `src/lib/chat/agent.ts`; when the agent's final contract is published only that file changes. When the agent cannot answer, a built-in static chatbot answers instead, automatically (see "Static chatbot fallback"). The agent's URL and key are server-only: they are never logged, never put in a response, and must never get a `NEXT_PUBLIC_` prefix.

On the homepage an inline "Ask mochk.ai" panel (`src/components/ChatPanel.tsx`), and on every other page a floating bubble in the bottom-right corner that opens the same panel (`src/components/ChatWidget.tsx`, hidden on Home so only one chat shows), call this route and stream the reply into a left/right chat: mochk.ai, the owner's own AI assistant (labelled as an AI assistant that only knows what is on the site, with its own avatar, `public/images/chat-avatar.svg`), answers on the left, the visitor's messages sit on the right, and a reply's related pages (the `sources` event) show as a "Related" strip of links under it. Only the conversation scrolls, so the message field stays in view; there are no shortcut buttons and no messages-left meter, because the backend falls back to a static chatbot on its own. The conversation is held in memory in the browser for the visit only (`src/lib/chat/conversation.ts`): it survives moving between pages, is never written to browser storage or cookies, and is gone after a reload; related pages stay on the reply and are never sent back. A "Stop" button halts a streaming reply (keeping what arrived), a failed reply (agent failure, refused request or dropped connection) shows a short message with "Try again", and a counter appears near the 1000-character message limit, counting as the route does; an over-long message is refused in the browser with the reason. The floating panel opens with focus in the message field, closes with its bubble or Escape (focus returns to the bubble), keeps clear of the header, the toasts and the on-screen keyboard, and keeps the message field in view on any screen, a phone in landscape included. See docs/DESIGN.md "Chat".

### Request

```json
{ "messages": [{ "role": "user", "content": "What have you built?" }] }
```

- `Content-Type: application/json`, otherwise `415`.
- `role` is `user` or `assistant` (no `system`); the last message must be the visitor's. Other keys on a message are dropped.
- Limits (`src/lib/chat/limits.ts`, shared with the UI): at most 20 messages, 1000 characters per message (after trimming, never empty), 8000 characters in total, 64 KB of body.

Invalid requests get JSON `{ "error": "<message>" }` and the agent is not called: `400` (bad JSON or shape, bad role, empty or too long message, too many messages, last message not the visitor's), `413` (body or total too large), `415` (not JSON). The message never echoes the input.

### Response

`200` with `Content-Type: text/event-stream`. Each event has an `event:` name and one `data:` line of JSON:

```text
event: chunk
data: {"text":"This is a test "}

event: chunk
data: {"text":"stand-in for mochk.ai."}

event: sources
data: {"sources":[{"kind":"project","title":"AI-assisted integration builder","href":"/projects/ai-integration-builder"},{"kind":"experience","title":"Senior Custom Solutions Engineer, BigPanda","href":"/experience#quest-role-bigpanda"}]}

event: done
data: {}
```

Zero or more `chunk` events, then optionally one `sources` event, then exactly one `done` or `error` event, after which the stream closes. An `error` event carries a short message for the visitor, for example `{"message":"The assistant is unavailable right now. Please try again in a moment."}`. It may follow some chunks. If the visitor disconnects, the call to the agent is aborted.

**Related pages (`sources`).** A reply may list pages of this site related to it, which the chat UI shows as a "Related" strip under the reply. The event comes after the last `chunk` and right before `done`, at most once, and never in a reply that ends in `error`; a reply without related pages simply has no `sources` event. Each entry is `{ "kind", "title", "href" }` (`src/lib/chat/sources.ts`):

- `kind`: `project` (a project page), `experience` (a role on the Experience page) or `source` (any other page, for example the skill map).
- `title`: the link text, whitespace collapsed, 1 to 120 characters.
- `href`: a site-relative path starting with a single `/` (for example `/projects/<slug>`, `/experience#quest-role-<id>`, `/about#skills`), at most 200 characters. Absolute and protocol-relative URLs (`https://…`, `//…`), schemes (`javascript:`, `data:`), backslashes, whitespace and control characters are refused.

At most 5 entries are sent, with duplicate paths removed. Entries that break any rule are dropped silently; the rest of the reply is unaffected. The browser reads the stream with `parseChatStream` (`src/lib/chat/sse.ts`), which yields typed events (`chunk`, `sources`, `done`, `error`) and checks the sources again, so UI code only ever sees safe links; assistant messages keep them in `ChatMessage.sources` (display only: the route strips the field from requests).

Over a soft rate limit the static chatbot answers in this same format; only at a hard ceiling far above it does the route answer `429` (see "Rate limiting").

The route is for the site's own pages: it sends no CORS headers and has no `OPTIONS` handler. It logs nothing about message content or the visitor; a failed agent call logs only the kind of failure (for example `HTTP 502` or `timeout`), and a switch to the static chatbot only its reason (for example `[chat] static fallback: agent_error`).

### Static chatbot fallback

A built-in static chatbot (`src/lib/chat/static-answers.ts`, streamed by `src/lib/chat/static-bot.ts`) answers common questions from the site's own content (`src/data/*.json`, read through the content repository). It streams exactly like the agent: `chunk` events, one `sources` event with related pages of the site, then `done`; it never ends in `error`. The route picks it automatically (`src/lib/chat/reply.ts`): the visitor does nothing and sees no mode control or limit message, and the reply makes clear it comes from the site. The UI keeps its AI label.

**Switch-over triggers.** The static chatbot answers instead of the agent when:

| Reason (logged) | When                                                                                                                                                                                   |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `no_agent`      | `CHAT_AGENT_URL` is not set (unless the message has a mock trigger; see "Mock agent").                                                                                                 |
| `rate_limited`  | The visitor is over a soft rate limit. The agent is never called.                                                                                                                      |
| `agent_error`   | The agent fails **before sending any text**: network error, non-2xx status, non-SSE or malformed response, an `error` event, or a stream that ends early. Sources it sent are dropped. |
| `agent_timeout` | The agent sends no text within 15 seconds (`CHAT_AGENT_FIRST_TEXT_TIMEOUT_MS` in `agent.ts`); the agent call is aborted.                                                               |
| `agent_empty`   | The agent finishes (`done`) without any text.                                                                                                                                          |

Once the agent has sent text, nothing switches: a later failure (an `error` event, a cut-off stream, the 60 second overall timeout) still reaches the visitor as an `error` event, and no static answer is spliced onto a half-finished reply. Each switch logs one line with the reason only, for example `[chat] static fallback: rate_limited`; never the question, the answer or anything about the visitor.

**What it answers.** Matching is simple and deterministic: the latest visitor message is lowercased, stripped of accents and punctuation, and checked for whole-word keywords in a fixed order, the first match winning:

1. Contact, hiring, email, phone or whereabouts: points to the Contact page. It never prints an email address, phone number or location (the content has none).
2. A project named by title or slug (or two distinctive title words, such as "integration builder"): its summary and tech, linking its page.
3. "Who are you / what can you do" (or asking about mochk.ai by name): introduces itself as mochk.ai, the owner's AI assistant.
4. A company from the Experience page: the role there and its one-line summary, linking the role.
5. A technology on the skill map or in a project's or role's tech (aliases such as "node" for Node.js, "terraform" for Terraform & IaC, "AI" for LLM integration): its skill-map rank and the projects and role that use it, linking its card on the skill map.
6. Projects, experience or skills in general: a short list (featured items first), linking the pages.
7. Who the owner is (the profile's title and bio), a plain "help", greetings and thanks.
8. Anything else: a friendly reply saying it only knows what is on the site, linking the Projects, Experience, skill map and Contact pages.

Answers are short, in plain wording and in the first person as the assistant (not the owner), and contain no dates, tenure or age signals. Related pages are real pages only: `/projects/<slug>`, `/experience#quest-role-<id>`, `/about?skill=<id>#skills`, `/about#skills`, `/projects`, `/experience`, `/about` and `/contact`, checked with the same rules as agent sources. If the content cannot be read, it still answers with the friendly pointer.

### Rate limiting

Each visitor gets a light per-visitor limit (`src/lib/chat/rate-limiter.ts`, values in `CHAT_RATE_LIMITS` in `src/lib/chat/limits.ts`). It protects the LLM budget; the chatbot agent enforces its own, stricter limits. Each limit has two levels:

| Limit                              | Soft limit: then the static chatbot answers | Hard ceiling: then `429` |
| ---------------------------------- | ------------------------------------------- | ------------------------ |
| Short window (fixed clock minutes) | 10 messages per minute                      | 60 messages per minute   |
| Daily cap (UTC day)                | 100 messages per day                        | 1000 messages per day    |

- **Over a soft limit** the visitor still gets a normal streamed `200` reply, from the static chatbot (see "Static chatbot fallback"), and the agent is never called. There is no limit message to show.
- **At a hard ceiling** the route answers `429`. The ceilings are far above anything a person typing into a chat box reaches (one message a second for a full minute, or a thousand in a day); they only stop scripts from using the static chatbot as a free CPU sink.

Only valid requests count (invalid ones do not), including those answered statically; requests refused with `429` do not count, so retrying does not push the reset later. At a hard ceiling the `429` carries a `Retry-After` header (seconds) and the same wait in the body:

```json
{
  "error": "You're sending messages quickly. Please wait a moment and try again.",
  "limit": "short",
  "retryAfterSeconds": 45
}
```

`limit` is `short` or `daily` (the ceiling reached); a daily refusal's `retryAfterSeconds` runs to the next UTC midnight.

**Visitor key.** The visitor's IP address (Netlify's `x-nf-client-connection-ip` on Netlify, otherwise the trusted `X-Forwarded-For` entry chosen by `CONTACT_TRUSTED_PROXY_HOPS`) is hashed with HMAC-SHA256 under `CHAT_RATE_LIMIT_SALT` together with the UTC day. The IP is never stored or logged; the store keeps only `YYYY-MM-DD/<hash>` keys with three counters, and the same visitor gets an unrelated key each day. Set `CHAT_RATE_LIMIT_SALT` to a long random secret in production (for example `openssl rand -base64 32`), server-only. Without it each server instance makes up its own salt, so on Netlify each instance keys visitors differently and the limits are effectively per instance (a warning is logged once).

**Store.** Counters live behind a small interface (`src/lib/chat/rate-limit-store.ts`) with two implementations:

- **Memory** (local development, tests, Docker, any host without Netlify Blobs): per server process, reset on restart, at most 10,000 visitors tracked.
- **Netlify Blobs** (production and Deploy Previews on Netlify): the site-wide store `chat-rate-limit`, shared by every function instance, read with strong consistency and written with conditional (ETag) writes. No setup is needed: Netlify provides the Blobs credentials to every function invocation, and `CHAT_RATE_LIMIT_STORE=auto` (the default) picks Blobs whenever that context is present. Set `memory` to opt out, or `blobs` to force it. Old days' keys are never read again; clear them from **Netlify → Blobs** if you like.

The first chat request logs which store is in use (`[chat] rate limit store: blobs`).

**Failures fail open.** If the store cannot be read or written (Blobs outage, missing Blobs context, repeated write conflicts), the request is allowed (to the agent) and the log gets only the store and error kind, for example `[chat] rate limit check failed (blobs, TypeError); allowing the request`. This is deliberate: the agent's own limits still apply, and a limiter outage should not take the chat down.

### Mock agent

Without `CHAT_AGENT_URL` (local development, CI, Deploy Previews unless you set it there) the static chatbot answers ordinary messages, as it would in production during an outage. The mock agent, a stand-in that streams a short canned reply word by word, is kept for tests and local development of the chat UI: it answers only messages that contain one of its two triggers, anywhere in the latest user message:

- `[mock:slow]`: the canned reply, one word every 400 ms (about 17 seconds in all), then a `sources` event and `done`, for testing "stop".
- `[mock:fail]`: three words, then an `error` event and no `sources` or `done`, for testing error and retry (an error after text, so it is passed on rather than replaced by a static answer).

Its related pages are real ones built from the content data: the first two featured projects (`/projects/<slug>`), the first featured role (`/experience#quest-role-<id>`) and the skill map (`/about#skills`). With `CHAT_AGENT_URL` set the triggers do nothing; a real agent just sees them as text.

### Chat agent contract

This is the proposed contract for the separate agent project (#48). It is provisional until the agent project publishes its own; only `src/lib/chat/agent.ts` implements it.

- **Request:** the site sends `POST <CHAT_AGENT_URL>` with `Content-Type: application/json`, `Accept: text/event-stream`, `Authorization: Bearer <CHAT_AGENT_KEY>` when a key is set, and the body `{ "messages": [{ "role": "user" | "assistant", "content": "..." }] }`: the validated, trimmed conversation, ending with the visitor's message. Nothing about the visitor (IP address, user agent, cookies) is sent.
- **Response:** `200` with `Content-Type: text/event-stream`, using the same events the site streams to the browser: `event: chunk` with `data: {"text":"..."}`, then `event: done` (`data: {}`), or `event: error` with `data: {"message":"..."}`, a short human-readable message the visitor will see (at most 200 characters are shown; keep URLs and internals out of it). Comment lines (`: ping`) work as heartbeats; unknown event names are ignored; `\n` and `\r\n` line endings both work.
- **Related pages:** optionally, `event: sources` with `data: {"sources":[{"kind":"project" | "experience" | "source","title":"...","href":"/..."}]}`, ideally after the text and before `done`. The site validates every entry by the rules in "Related pages" above, drops the ones that fail without failing the reply, keeps at most 5, and sends the event to the browser right before `done` whatever its position in the agent's stream. If several arrive, the last one with a valid entry wins. A `sources` event that is not valid JSON is ignored. Links must be paths on this site; the agent should take them from the site's content API (`/api/projects`, `/api/experience`).
- **Failures:** before any text, a non-2xx status, a non-SSE response, a malformed `chunk`, an `error` event, a stream that ends without `done`, or no text within 15 seconds make the site answer with the static chatbot instead (see "Static chatbot fallback"). After text, the same failures, or no complete reply within 60 seconds, reach the visitor as an `error` event with a generic message.
- The agent should enforce its own limits too; the site's request validation is a first line of defence (see "Rate limiting").

## Content and data layer

Content lives in JSON files in `src/data/` (`profile.json`, `projects.json`, `experience.json`) and is validated by zod schemas in `src/lib/schemas/`. Pages and API routes never read files directly; they call `getRepository()` from `src/lib/data`, which returns a `PortfolioRepository` for the configured `DATA_SOURCE`. The JSON repository validates and deep-freezes its data, so it cannot be mutated by callers.

The bundled content is the owner's real profile, work history and work case studies (projects have no code or live links). Privacy rules for content (see docs/DESIGN.md "Content and privacy"):

- No email address, phone number, postal address or location anywhere: the profile and experience schemas have no such fields, and zod strips unknown keys, so a stray `email` in the JSON never reaches a page or the API. Visitors get in touch only through the `/contact` form, whose inbox is a server-only env var.
- Employers may be named; their customers are described generically ("a global sightseeing tour operator"), never by name.
- No durations or age signals are shown, and no dates are invented: only real dates go in the JSON (today the four main roles). Everything else leaves `startDate`/`endDate` out and sets `order`. A role's dates are published (page and API, as "Nov 2022 – Jun 2026") only when it sets `showDates: true`; every other date is used for ordering only.

To add a new source, such as a headless CMS or a custom content API:

1. Add `src/lib/data/<name>-repository.ts` implementing `PortfolioRepository` and validating its output with the schemas.
2. Add `<name>` to `DATA_SOURCES` in `src/lib/config/server.ts`.
3. Add one `case` in `getRepository()` in `src/lib/data/index.ts` (the compiler flags a missing case).

Image rules: images must be site paths under `public/` (for example `/images/portrait.jpg`); remote URLs are rejected by the schemas. Once a CMS is added, add its asset host to `images.remotePatterns` in `next.config.ts` and widen `imageSrcSchema`. Links must be `http:` or `https:` URLs. Dates are optional: give `startDate` and `endDate` together (`YYYY-MM`, `endDate: null` means ongoing, and it may not be earlier than `startDate`) or leave both out. Ordering (`sortForDisplay` in `src/lib/data/repository.ts`): dated entries first, newest first; then undated entries by `order` (a positive integer, 1 first; entries without one go last). Projects take an optional `status` (`complete` or `active`); without it the status comes from `endDate` (`null` is active, otherwise complete).

### Adding project media

A project can show a "Media" section after its details: diagrams, screenshots and interactive documents, in a neutral frame so they read as real documentation. Add an optional `media` array (at least one item, shown in order) to the project in `src/data/projects.json`. Every item has a `caption` and may have a `description`: 1 to 8 plain-text paragraphs (at most 1200 characters each, no HTML) shown as body text after the item, so a diagram can be split and explained. Two types:

```json
"media": [
  {
    "type": "embed",
    "provider": "lucid",
    "src": "https://lucid.app/documents/embedded/<document id>",
    "openUrl": "https://lucid.app/lucidchart/<document id>/view",
    "title": "Accessible name of the iframe, e.g. Order flow architecture diagram",
    "caption": "Shown under the diagram"
  },
  {
    "type": "image",
    "src": "/images/projects/<slug>/screenshot.png",
    "alt": "What the image shows",
    "width": 1600,
    "height": 900,
    "caption": "Shown under the image",
    "description": ["First paragraph explaining it.", "Second paragraph."]
  }
]
```

- **embed**: a Lucid document in Lucid's embedded viewer (the document id is the UUID in the document's Lucid URL). `src` must be exactly `https://lucid.app/documents/embedded/<uuid>` and `openUrl` an `https://lucid.app/...` link; anything else (another host, `http:`, `javascript:`) fails validation at build time. The page shows a click-to-load placeholder: nothing is requested from Lucid until the visitor presses "Load interactive diagram". "Open in Lucid" opens `openUrl` in a new tab, which is also the full-screen option on phones. The document must be shared publicly in Lucid, or visitors see Lucid's sign-in page in the frame.
- **image** (what the project pages use today; the diagrams live in `public/images/projects/diagrams/`): a screenshot or diagram file under `public/images/` (`src` must start with `/images/`; no remote URLs or `..`). `alt` is required (summarise what it shows, the flow for a diagram); `width` and `height` must be the file's real pixel size. The image fits the content width (a very tall one is capped at about 80% of the screen height and shown whole); a click on it or "View full size" opens a full-screen viewer to pan and zoom it. Export diagrams at about 2x so they stay sharp when zoomed.
- No customer names, PII or dates in captions, titles, alt text or the media themselves (docs/DESIGN.md "Content and privacy").
- Another embed provider needs a new `provider` value and URL schemas in `src/lib/schemas/media.ts`, its origin in `FRAME_SRC_ORIGINS` (`src/lib/embed-origins.ts`, which feeds the CSP `frame-src`) and a name in `PROVIDER_NAMES` (`src/components/mediaStyles.ts`).

### Writing a project case study

Every project page follows the same structure (#98). All of these fields are optional; each section renders only when its field is set, in this order, so a project can grow one section at a time. Text is plain: it is rendered as text, never as Markdown or HTML, and text containing an HTML element (such as `<b>`, `<script` or `<!--`) fails validation, while code-like brackets such as `Promise<void>` or `<slug>` are fine. The top sections take 1 to 4 paragraphs of at most 1200 characters each. Aim for a top of the page a reader can skim in about 30 seconds: short paragraphs, and the depth in `documentation`, which follows it on the same page.

```json
"problem": ["Who had the problem and why it mattered."],
"role": ["What I owned."],
"team": "Team of four",
"approach": ["How it works."],
"approachMedia": ["architecture"],
"keyDecisions": [{ "title": "A queue over direct calls", "explanation": "Why, and what it cost." }],
"outcome": ["What changed."],
"outcomeStats": [{ "value": "40%", "label": "Less manual work" }],
"doDifferently": ["What I would change next time."],
"demo": { "key": "my-demo", "kind": "simulation", "caption": "What it shows." },
"documentation": [
  { "heading": "Architecture", "paragraphs": ["The deeper write-up."], "media": ["screens"] }
]
```

- **Top of the page** (under the description): Problem, My role, Approach (with up to two diagrams), Key decisions (1 to 4 trade-offs), Outcome (up to 4 stat tiles, then the text) and What I'd do differently. `team` shows as "Team" in the details panel.
- **`media` references**: give a media item an `id` (a lowercase, hyphenated slug, unique within the project) and list it in `approachMedia` or a documentation section's `media` to show it there; it then leaves the closing "Media" section. A reference must name an existing item, and each item can be shown in one place only.
- **`demo`**: `key` names a component registered in `DEMO_REGISTRY` (`src/components/demos/registry.ts`); `kind` is `rebuild` or `simulation`. The page wraps it in a frame labelled "Rebuild with made-up data" or "Simulation with made-up data". Demos use made-up data only. A key that is not registered renders nothing.
- **`documentation`**: up to 12 sections, each a `heading` and 1 to 12 `paragraphs`, plus optional `media` ids. It sits in a "Documentation" section, open on the page: a project page is the full write-up, so nothing is folded away. A line lists the section headings first.
- `outcomeStats` are real numbers only, never invented, and no field may name a customer or carry a date (docs/DESIGN.md "Content and privacy").

### Editing the experience

Each entry in `src/data/experience.json` is one role:

```json
{
  "id": "bigpanda",
  "company": "BigPanda",
  "role": "Senior Custom Solutions Engineer",
  "companyDescription": "AI observability startup · ~300 people",
  "summary": "Served as BigPanda's forward deployed engineer for custom solutions, working directly with large enterprise customers in every sector.",
  "startDate": "2022-11",
  "endDate": "2026-06",
  "showDates": true,
  "featured": true,
  "highlights": [
    "Designed and deployed 40+ production-grade serverless integration microservices…"
  ],
  "tech": ["TypeScript", "React"]
}
```

- `featured` (optional): the role is one of the main roles, a full card that starts open. Every other role is listed after an "Earlier experience" divider as a compact card (title, company and summary always visible), collapsed; it opens to show its bullets and tags, and a role with neither shows no chevron.
- `showDates` (optional): publish the month range ("Nov 2022 – Jun 2026", "Present" for `endDate: null`). It needs both real dates; without it the dates never leave the server.
- `companyDescription` (optional): one muted line about the employer from the resume. Never name customers or give a location.
- `summary` (optional): the role in one sentence, "my main role there" (the resume's line under the company description), shown as a muted paragraph under the card header, above the bullets. Every role has one today; don't repeat it as a bullet.
- `highlights`: the bullets. To give an earlier role more detail, add strings here; they render under its summary with no other change.
- `tech`: tags. A tag whose name matches a skill in `profile.skillTree` (compared case-insensitively) links to `/about?skill=<id>#skills`, which opens that skill's card on the map; other tags stay plain.
- `order` (undated roles): position after the dated ones, 1 first.

The "Class progression" sidebar (from 1024 px; in the right page margin from 1536 px) lists every role title in the same order and jumps to it; a link to `/experience#quest-role-<id>` opens that role.

"Key achievements" at the top of the page are `profile.achievements` (the same metrics as Home). Give an achievement an `experienceId` (a role's `id`, for example `"bigpanda"`) to add an "Earned at <company>" link that opens that role; an id that matches no role shows no link.

### Editing the skill tree

The About page skill map comes from `skillTree` in `src/data/profile.json`: a list of branches (Front end, Back end, ...), each with skills that grow out from the branch's hub. Every hub hangs off a start node (the logo). Visitors can switch between two layouts, **Constellation** (the default: the start node in the centre, hubs on a ring around it, skills on rings further out) and **World tree** (start node at the top, hubs side by side below it, each branch's skills branching off to the right of a vertical trunk), and pan and zoom the map. Clicking a branch's hub collapses or expands that branch, and the button beside the layout switch does it for all of them; clicking a skill opens its card. Their choice of layout is remembered in `localStorage` (`mochkai:skill-map-layout:v1`).

```json
"skillTree": [
  {
    "id": "frontend",
    "name": "Front end",
    "icon": "frontend",
    "skills": [
      { "id": "frontend-frameworks", "name": "Front end frameworks", "rank": "proficient" },
      { "id": "react", "name": "React", "rank": "mastered", "requires": ["frontend-frameworks"], "icon": "react" }
    ]
  }
]
```

- `id`: a lowercase slug (`a-z`, `0-9` and single hyphens, for example `ci-cd`), unique across the whole tree. Branch ids must be unique too.
- `name`: shown under the node. It is also the `/projects?tech=` filter, so write it exactly as projects list it in their `tech` (compared case-insensitively). Names must be unique.
- `rank`: `mastered`, `proficient` or `learning` (3, 2 or 1 lit segments of the ring around the node, and 3, 2 or 1 lit pips in the details panel).
- `requires` (optional): ids of prerequisite skills **in the same branch**. Leave it out, or use `[]`, to hang the skill directly off the branch hub. A skill can require several skills. Branches are grouped under **master skills** (Front end frameworks, Databases, ...): ordinary skills on the hub, or under another one, that their tools require.
- `icon` (optional, on skills and branches): which icon to draw. Leave it out to use the icon named after the id. Every current skill and branch has an icon of its own (only React and React Native share one, React's logo), and a unit test keeps it so; the map still draws a neutral rune glyph for an id without one, so add an icon with each new skill. The icons are inlined in `src/lib/skill-icons.ts` (no CDN), keyed by skill or branch id; some stand for a wider topic, for example `langgraph` (the LangChain logo), `serverless` (AWS Lambda), `java` (OpenJDK), `ios` (Apple), `mocha-chai` (Mocha), `diagramming` (draw.io) and `mysql` (only the dolphin of its logo). An unknown name fails the build with the list of known ones. To add an icon, copy its path data from [Simple Icons](https://simpleicons.org) (brand logos) or [Lucide](https://lucide.dev) (line icons) into that file under a new key.
- No coordinates: a skill's ring (Constellation) or column (World tree) is its longest prerequisite chain, and positions, connector lines and the fitted view box are worked out from that (`src/lib/skill-tree.ts`, unit-tested). The Constellation is grouped: every skill sits in the middle of its own slice of the circle with its children fanned out behind it in file order, a branch gets as much of the circle as its skills need, and skills with no children alternate between two distances. Rings move outward only when content would not fit, so no node, label or connector covers another node. In the World tree, skills with no children take one row each, in file order from top to bottom, and a parent sits in the middle of its children, so a branch gets taller with every such skill and wider with every level. A skill that requires several skills sits next to the deepest one (the first listed, if equal) and is connected to all of them.
- "Used in N projects" is counted from the projects and "Used in N companies" from the experience entries' `tech` (same matching rule; the link opens `/experience?tech=`), never set by hand.

The data is validated with zod, so `npm run build` (and `npm test`) fail with a message naming the problem on: a duplicate id or name, a `requires` that points to an unknown id, to itself or to a skill in another branch, a cycle (for example `Cycle in skill tree: a -> b -> a`) and an unknown `icon`.

Icon licences: brand logos come from Simple Icons (CC0 1.0; the logos remain trademarks of their owners) and line icons from Lucide (ISC License). The Lucide copyright and permission notice is kept at the top of `src/lib/skill-icons.ts`.

## Public API

A read-only JSON API for other projects. All endpoints use `GET` (and `OPTIONS` for preflight). `/api/chat` is not part of it: it is same-origin only (see "Chat").

| Endpoint               | Returns                                                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/api/health`          | `{ "status": "ok" }` (liveness check)                                                                                                                        |
| `/api/profile`         | The profile object (name, title, bio, about, avatar, socials, skill tree, scoreboard fields; no email or location)                                           |
| `/api/projects`        | Array of projects in display order (see `order`), without dates (each has a `status`, plus its case-study fields when set). Optional `?featured=true\|false` |
| `/api/projects/[slug]` | A single project, without dates (with its case-study fields, when set)                                                                                       |
| `/api/experience`      | Array of experience entries, most recent first; `startDate`/`endDate` only on `showDates` roles                                                              |

Errors are JSON `{ "error": "<message>" }`:

- `400`: `?featured` was something other than `true` or `false`.
- `404` `{ "error": "Project not found" }`: unknown or malformed slug. The input is never echoed back.
- `500` `{ "error": "Internal server error" }`: unexpected failure; details are only in the server log.

Unknown `/projects/<slug>` pages show the not-found page with HTTP 404. The check runs in Proxy (`src/proxy.ts`) against the bundled project data, is case-sensitive, and must be updated when content moves to a CMS.

CORS: no cross-origin access by default. Set `CORS_ALLOWED_ORIGINS` to allow browser origins. For an allowed origin (or any origin with `*`), responses carry `Access-Control-Allow-Origin`, `Access-Control-Allow-Methods: GET, OPTIONS`, `Access-Control-Allow-Headers: Content-Type` and `Access-Control-Max-Age: 86400`. Other origins get only `Vary: Origin`. `OPTIONS` requests are answered with `204` and the same CORS headers.

Every response, including pages and static files, also sends `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY` and `Content-Security-Policy: frame-ancestors 'none'; frame-src https://lucid.app`: the site cannot be embedded in frames, and the only frames it may load are Lucid's embedded viewer (project media). The `frame-src` origins come from `src/lib/embed-origins.ts`, shared with the media schema. The `X-Powered-By` header is disabled.

## Testing

- Unit and component tests: `npm test` (Vitest, jsdom, Testing Library).
- End-to-end tests: `npm run test:e2e` (Playwright, chromium). They build the app and run the production server on port 3100, so they do not clash with the dev or Docker ports. Change the port with `E2E_PORT`.
- First-time e2e setup: `npx playwright install chromium`. On Linux/WSL, chromium also needs system libraries: `sudo npx playwright install-deps chromium`.

## Project structure

```
src/
  app/          Pages (/, /about, /contact, /projects, /projects/[slug], /experience) and /api routes
  components/   UI components
  data/         JSON content (profile, projects, experience)
  lib/
    config/     Validated environment variables (server and public)
    chat/       Chat request validation, agent adapter, static chatbot fallback, SSE and rate limiter
    contact/    Contact form schema, spam checks, rate limiter and Resend sender
    data/       Repository interface and implementations
    http/       API helpers: JSON responses, CORS, error wrapper
    schemas/    zod schemas for the content
e2e/            Playwright tests
tests/          Vitest tests (API routes, pages) and shared setup
public/         Static assets, including images
scripts/        Build helper scripts
```

## Known limitations

- There is no dark-mode toggle; the site follows the system setting.

## Deployment

### Netlify (previews and production)

`netlify.toml` configures the build. With the repository imported from GitHub, Netlify builds production from `master` and every pull request as a **Deploy Preview** (the link appears on the PR).

In Netlify, open **Site configuration → Environment variables** and set the contact form keys for the **Production** context only:

- `RESEND_API_KEY`
- `CONTACT_TO_EMAIL`
- `CONTACT_FROM_EMAIL`

Also set `CHAT_RATE_LIMIT_SALT` (a long random secret) for all contexts, so the chat rate limit is shared between function instances. The limiter uses Netlify Blobs automatically; nothing else needs configuring (see "Chat" → "Rate limiting").

Previews then have no keys: the form validates but reports that sending isn't configured, so test submissions can never email you. Set `NEXT_PUBLIC_SITE_URL` to the production URL for the Production context. Previews and branch deploys use their own URL automatically. Netlify also adds `X-Robots-Tag: noindex` to previews.

### Other options

- The Docker image on a VPS (for example Hetzner, or Fly.io), optionally managed with Coolify.
- A container platform such as Google Cloud Run.

Remember that `NEXT_PUBLIC_*` variables and `DATA_SOURCE` are baked in at build time.

## Contributing

- Work on a feature branch; changes are reviewed and merged into `master` through pull requests.
- Before opening a PR, run `npm run lint`, `npm run typecheck`, `npm test`, `npm run format:check` and `npm run build`, plus `npm run test:e2e` for UI or route changes.
- Update `changelog.md` with every change.
