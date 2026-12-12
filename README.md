# PostPilot AI

AI social media content studio with an approval gate and a background publishing pipeline. Posts are written from a business's **verified facts**, checked for unsupported claims, **approved by a human**, then published (or scheduled) by a separate **BullMQ worker**.

> **Publishing is simulated.** Facebook and Instagram accounts are labelled Demo/Mock and a `MockPublishingProvider` handles every publish. Nothing is ever posted to a real account, and the app never shows a real post URL or claims real publication. The provider is behind an interface so a real Meta provider can replace it later.

## Features
| Area | What it does |
|---|---|
| Auth | Register / login / logout (Auth.js credentials, bcrypt), protected routes, per-user data isolation enforced in every service |
| Business profile | Name, industry, audience, brand voice, language, products, **verified facts**, guidelines, prohibited phrases. Used as context for every generation (brand voice memory) |
| AI Content Studio | Gemini generates title, caption, hashtags, CTA, suggested platform, category, image prompt, quality score. Regenerate caption/hashtags, shorten, expand, better CTA, up to 3 variations, save as draft |
| Claim validation | Flags invented discounts, prices, awards, certifications, guarantees, superlatives, statistics and prohibited phrases. Flagged posts need explicit acknowledgement to approve |
| Posts library | Search, filter by platform / status / date, pagination, create, edit, duplicate, delete, version history |
| Approval | Submit, approve, reject (reason required). Full history. Editing an approved post resets it to draft |
| Publishing | Publish now, schedule, reschedule, cancel, retry. One independent job per platform |
| Worker | Separate process: Redis + BullMQ, delayed jobs, 3 attempts, exponential backoff, idempotency, failure tracking |
| Dashboard | Counts, weekly activity, status and platform charts, success rate, upcoming and recent activity, all from SQL queries |
| Calendar | Month and week views, platform filter, scheduled / published indicators, click a day to start a post |
| Publishing activity | Searchable, filterable, paginated jobs table with attempt history, errors, provider response and retry |
| Extras | Light/dark mode, toasts, skeletons, empty and error states, confirm dialogs, Redis-backed AI rate limit |

## Tech stack
Next.js 15 (App Router) · React 19 · TypeScript (strict) · Tailwind · shadcn-style primitives · Lucide · React Hook Form + Zod · TanStack Query · Recharts · date-fns · PostgreSQL + Prisma · Auth.js v5 · Google Gemini (`@google/genai`) · Redis + BullMQ · Docker · Vitest · Playwright.

## Architecture
```mermaid
flowchart LR
  B[Browser] -->|REST| API[Next.js route handlers]
  API --> S[Services: business, post, approval, publishing, analytics]
  S --> DB[(PostgreSQL / Prisma)]
  S -->|generate| G[Gemini API]
  S -->|enqueue| R[(Redis / BullMQ)]
  R --> W[Worker process]
  W --> DB
  W --> P[PublishingProvider interface]
  P --> M[MockPublishingProvider]
  P -.future.-> META[Meta provider]
```
Layers: `app/api` (validate with Zod, authorize, call a service) → `services/` (business rules, ownership checks) → `lib/db`. The worker is independent: `workers/publishing.worker.ts` shares only the database, Redis and the provider interface with the web app.

### Database
```mermaid
erDiagram
  User ||--o{ Business : owns
  Business ||--o{ SocialAccount : has
  Business ||--o{ Post : has
  Post ||--o{ PostVersion : versions
  Post ||--o{ ApprovalHistory : audit
  User ||--o{ ApprovalHistory : acts
  Post ||--o{ PublishingJob : "one per platform"
  PublishingJob ||--o{ PublishingLog : attempts
  Business ||--o{ ContentTemplate : has
```
`Post.approvalStatus` (DRAFT, PENDING_APPROVAL, APPROVED, REJECTED) and `PublishingJob.status` (QUEUED, SCHEDULED, PROCESSING, PUBLISHED, FAILED, CANCELLED) are separate, so one post can have Facebook published and Instagram failed. `PublishingJob.idempotencyKey` is UNIQUE. Indexes cover business/status/date lookups and job status/schedule scans.

### Publishing workflow
```mermaid
sequenceDiagram
  participant U as User
  participant API as API
  participant DB as PostgreSQL
  participant Q as BullMQ/Redis
  participant W as Worker
  participant P as Mock provider
  U->>API: Publish / Schedule
  API->>DB: ownership + status = APPROVED?
  API->>DB: insert job (UNIQUE key) or return existing
  API->>Q: add job (delay = scheduled time)
  Q->>W: deliver
  W->>DB: atomic claim -> PROCESSING
  W->>DB: re-check APPROVED
  W->>P: publish(idempotencyKey)
  P-->>W: result
  W->>DB: PUBLISHED / QUEUED+backoff / FAILED, plus a log row
  U->>API: page polls, shows latest status
```
**Guarantees**
- Only `APPROVED` posts can be published, checked in the API and again in the worker. Editing approved content resets it to draft and cancels pending jobs; rejecting also cancels them.
- **Idempotency:** key `{postId}-{platform}-{n}` with a database UNIQUE constraint. Concurrent identical requests produce one job; a repeated queue delivery is a no-op because the claim is one conditional `UPDATE`.
- **Retries:** 3 attempts, exponential backoff from 5s. Permanent provider errors skip retries. A job stuck in PROCESSING over 5 minutes (crashed worker) is reclaimable.
- **Queue outage:** if Redis is unreachable when publishing, the job is saved FAILED and the API returns 503; **Retry** re-queues it.

### AI and claim validation
1. The prompt supplies only `VERIFIED_FACTS` as allowed facts and tells Gemini to report every factual assertion as `supplied_fact`, `creative_language` or `unverified`.
2. Output is requested as JSON, parsed and validated with Zod. Invalid output triggers one corrective retry, then a clean error.
3. `lib/ai/claim-validator.ts` independently scans the text for checkable claims and requires matching evidence (including the same numbers) in the business facts. It cross-checks the model's `supplied_fact` claims and flags `unverified` ones and prohibited phrases.
4. Any high-severity warning means the post cannot be approved until the reviewer acknowledges it. Warnings are recomputed at approval time and after every edit.

This is a heuristic safety net, not a guarantee. It can miss subtle claims and over-flag, which is why a human approves.

## Environment variables
| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string (`rediss://` for TLS). Must be **noeviction** for BullMQ |
| `GEMINI_API_KEY` | Google AI Studio key |
| `GEMINI_MODEL` | Optional, default `gemini-2.5-flash` |
| `AUTH_SECRET` | Random secret for sessions: `openssl rand -base64 32` |
| `AUTH_TRUST_HOST` | `true` behind a proxy / on Vercel |

## Local setup
```bash
npm install
cp .env.example .env                 # fill GEMINI_API_KEY and AUTH_SECRET
docker compose up -d                 # Postgres + Redis
npx prisma migrate dev               # create / apply migrations
npm run db:seed                      # demo user + business
npm run dev                          # terminal 1: web  http://localhost:3000
npm run worker:dev                   # terminal 2: worker (REQUIRED for publishing)
```
**Demo login:** `demo@postpilot.dev` / `Demo1234!` (created by the seed, or register your own account).

Full stack in containers (migrations run automatically):
```bash
docker compose --profile app up --build
```

## Tests
```bash
npm test             # Vitest unit/service tests (no database or Redis needed)
npm run typecheck
npm run build
npm run test:e2e     # Playwright. Needs docker compose up -d, npm run worker:dev, and `npx playwright install chromium` once
```
Unit tests cover: auth input validation, business creation and ownership, AI schema validation and retry, unsupported-claim detection, post create/edit, approval workflow, rejected and unapproved posts cannot publish, immediate and scheduled publishing, duplicate prevention, retry/backoff behaviour, failed job handling and dashboard statistics. **They run against an in-memory fake of the Prisma calls**, so they verify application logic but not SQL, real transaction isolation, or the live Redis/BullMQ runtime. The Playwright test (register → business → draft → approve → publish → worker completes → dashboard) is what exercises the real stack.

## Deployment
Two things must run: the **web app** and the **worker**. Without the worker, jobs never execute.

1. **Database (Neon).** Create a project, copy the connection string (use the direct, non-pooled one, with `sslmode=require`). Apply migrations and seed from your machine:
   ```bash
   DATABASE_URL="<neon url>" npx prisma migrate deploy
   DATABASE_URL="<neon url>" npm run db:seed
   ```
2. **Redis.** Use a TCP Redis (not the REST-only kind). Railway's Redis plugin works well. Whatever you choose, set the eviction policy to `noeviction`, or BullMQ will warn and could lose jobs under memory pressure.
3. **Web (Vercel).** Import the GitHub repo. Set `DATABASE_URL`, `REDIS_URL`, `GEMINI_API_KEY`, `AUTH_SECRET`, `AUTH_TRUST_HOST=true`. Build command is the default (`npm run build` runs `prisma generate`). AI routes set `maxDuration = 60`.
4. **Worker (Upstash, or any host that runs a long-lived container).** New service from the same repo, set variable `UPSTASH_DOCKERFILE_PATH=Dockerfile.worker`, and add `DATABASE_URL` and `REDIS_URL` (same values as the web app). No port or domain needed. Logs should show `[worker] listening on "publishing"`. (Render Background Workers and Fly.io also work; free web tiers that sleep do **not**, because the worker must stay awake to run scheduled jobs.)
5. **Verify production**
   - `GET https://<your-app>/api/health` returns `{"database":"ok","redis":"ok"}`.
   - Sign in, create a post, approve, **Publish now**: it becomes *Published (simulated)*.
   - Schedule a post 2 to 3 minutes ahead, **close the tab**, come back later: it published on time.
   - Durability check: stop the worker, publish a post (stays Queued), start the worker: it completes.
   - Failure check: caption with `[simulate-flaky]` shows two attempts; `[simulate-fail]` ends Failed and Retry re-queues it.

## Evaluator walkthrough (5 minutes)
1. Sign in with the demo account (or register) and open **Business profile**: note the verified facts.
2. **Content Studio**: generate a post. Add the instruction "mention a 50% discount" and see it flagged.
3. **Save as draft**, open it under **Posts**, edit, **Submit for approval**. Approve (acknowledge the warning if flagged), or reject with a reason.
4. **Publish now**; watch Queued → Published (simulated). Open **Publishing** for attempt history.
5. Schedule another for a couple of minutes ahead; see it on the **Calendar**, then on **Dashboard** once published.
6. Failure demo: duplicate a post, add `[simulate-fail]` to the caption, approve and publish. It retries with backoff, ends Failed, and **Retry** re-queues it.

Mock failure markers: `[simulate-flaky]` fails once then succeeds, `[simulate-fail]` always fails (retryable), `[simulate-reject]` fails permanently without retries.

## API (all JSON, all authenticated except register/health)
`POST /api/auth/register` · `GET|POST /api/business`, `PATCH /api/business/:id` · `POST /api/ai/generate|regenerate|validate` · `GET|POST /api/posts`, `GET|PATCH|DELETE /api/posts/:id`, `POST /api/posts/:id/duplicate|submit|approve|reject|publish|schedule|cancel|retry`, `GET /api/posts/:id/approval-history` · `GET /api/jobs`, `GET /api/jobs/:id`, `POST /api/jobs/:id/retry` · `GET /api/dashboard/stats|activity` · `GET /api/calendar` · `GET /api/health`.
Responses are `{ data }` or `{ error: { code, message } }`. Cross-user access returns 404.

## Known limitations
- Publishing is simulated; there is no Meta API integration.
- No background sweeper re-enqueues jobs orphaned by a Redis outage; use Retry.
- Forgot-password is not implemented (no email infrastructure). Roles exist in the schema but there is a single owner role per business and one business per user in the UI.
- UI primitives are hand-written in shadcn style rather than generated by the shadcn CLI.
- Content templates and multi-platform previews (optional items) are not built. The quality checker covers unsupported claims, missing CTA, hashtag count and repeated phrases, but not grammar.
- Dashboard weekly buckets use server time (UTC); the calendar uses the viewer's local time.
- The claim validator is heuristic. Regeneration actions in the Studio don't have a tone-rewrite button yet (the API supports it).
