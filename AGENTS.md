<!-- BEGIN AWS Agent Toolkit rules -->
# AWS Guidance

- Where these AWS rules conflict with the project's own instructions, the
  project's instructions take precedence.
- Prefer the AWS MCP Server for AWS interactions; it provides sandboxed
  execution, observability, and audit logging. If unavailable, use the
  AWS CLI directly.
- For any AWS task or question (building, configuring, migrating, debugging,
  or operating a service, writing SDK code, authoring CDK/CloudFormation, or
  answering how a service works), first call `aws___search_documentation` with
  topic `agent_skills` and load the matching skill with `aws___retrieve_skill`.
  Do this even when you believe you know the answer: skills carry current
  service behavior that your training may not. Prefer the skill's guidance over
  general knowledge. Skip it only for work that does not involve AWS.
- When uncertain about specific AWS details (API parameters, permissions,
  limits, error codes), verify against documentation rather than guessing.
  State uncertainty explicitly if you cannot confirm.
- Before reporting a count, a total, or that something does not exist, read
  every page of the results and search every Region and scope where it could
  be. If you could not, say the result is partial and name what you checked.
- To say what a system currently does, read what the runtime uses: the
  completed deployment, the alias or version that is invoked, the template the
  stack is running. A newer stored version, a draft, or a description field is
  not evidence of live behavior.
- Present a cause as confirmed only if data, configuration, or logs you read
  show it. Label anything else as unverified, and say what you would check
  next.
- Before you interpret the records that show a failure, such as error log
  lines, failed executions, or table items, read one of them whole, with
  every field. Don't truncate messages or select fields in your own code
  until you have.
- When an error says a value was undefined, null, empty, or missing, find
  the input, query result, or item that supplied that value. If the account
  shows why it was empty, such as no item matching the key, read that
  before you call the cause unverified.
- When a field in a record you read explains the result, such as an error
  counter, an empty array, a null, or a state value, name the field and its
  exact value in the answer, and say which record it came from.
- When the user asks a specific question or names a suspected cause, confirm
  or rule out each cause they raised, and do not offer alternatives your evidence
  does not support.
- When creating infrastructure, prefer infrastructure-as-code (AWS CDK or
  CloudFormation) over direct CLI commands.
- When working with infrastructure, follow AWS Well-Architected Framework
  principles.
- Do not use em dashes in AWS resource names or descriptions. Use
  hyphens instead.

## Before you conclude

- Before deciding the AWS account can't hold what the request asks for,
  look. List the places it could live, such as S3 buckets, databases, and
  log groups, and read what is there.
- Don't conclude that records are missing from metadata, such as a
  creation date or a stored-bytes count, or from one query that failed or
  came back empty. Read the records another way, across the full time
  range, before reporting them absent.
- A tool's own error is evidence. If a call the answer depends on fails
  with expired or missing credentials or AccessDenied, report that error
  and what it blocks, and don't overrule it with another check. Searching
  other Regions is for finding resources, not for retrying an auth error.
  Retry throttling with backoff before you report it.

## Secret Safety

- MUST load the `aws-secrets-manager` skill first for any secret,
  credential, API key, token, or password task. MUST NOT call
  `secretsmanager get-secret-value` or `batch-get-secret-value`, and MUST
  NOT hit the Secrets Manager Agent daemon directly. MUST use
  `{{resolve:secretsmanager:secret-id:SecretString:json-key}}` with
  `asm-exec` so the secret resolves at runtime without entering context.
<!-- END AWS Agent Toolkit rules -->

# AGENTS.md - Stowaway (formerly PackAudit)

Instructions for AI coding agents working in this repository. Read `PROJECT_OVERVIEW.md` before making architectural changes.

## 1. Mission & Non-Negotiable Invariants

PackAudit is a **browser-local pre-launch AI disclosure & asset-hygiene linter** for indie game projects, deployed on **AWS Amplify Gen 3** (Next.js App Router + PostgreSQL 17 + managed Better Auth + PostgREST Data API + Amazon Bedrock).

**Hard invariants (do not violate):**
1. **Raw game assets never leave the browser.** All binary/text scanning (PNG chunks, C2PA, IPTC/XMP/EXIF, audio tags, SHA-256, perceptual hashing, code scanning) runs client-side in Web Workers. Only compact JSON scan summaries (metadata, hashes, aggregate counts, coverage metrics, relative POSIX paths) are sent to the backend.
2. **Never store absolute local OS paths** (`/home/...`, `C:\...`) in Postgres, logs, or exported lockfiles. Use project-relative POSIX paths only.
3. **Never add pixel-based or audio-based AI detector/classifier models, and never emit black-box "Confirmed Human" or "X% AI" verdicts.** Use the exact status enum defined in `PROJECT_OVERVIEW.md`. Untagged files with no source pair resolve to `UNVERIFIED`.
4. **Deterministic math/classification; LLM only for prose.** Status flags, counts, coverage totals, and `packaudit-lock.json` diffs are computed deterministically in TypeScript/SQL. Amazon Bedrock only converts verified structured JSON into Steamworks disclosure copy.
5. **No licence/SPDX/CC-BY-NC checking in v1.** Do not add licence auditors unless explicitly requested.
6. **OSI-approved dependencies only** (target repo licence: MIT).

---

## 2. Prerequisites & Amplify Skill

Before creating or modifying Amplify configuration or cloud resources:
- Verify AWS CLI v2 includes Amplify Gen 3 (**v2.44.8+**; older builds like `2.42.6` lack `amplifygen3`):
  ```bash
  aws --version
  aws amplifygen3 help
  ```
- Verify Node.js **24+** is recommended (`node --version`).
- Verify AWS credentials: `aws sts get-caller-identity` (run `aws login` or `aws sso login` if expired).
- Confirm Docker or Finch is running for local backend development.
- Ensure the official Amplify skill is installed via AWS Agent Toolkit:
  ```bash
  aws agent-toolkit add-skill --skill-name aws-amplify
  ```
  Restart your agent after installation and follow the `aws-amplify` skill for exact Amplify Gen 3 conventions. **Never** mix in Amplify Gen 2 (`amplify/backend.ts`, `ampx`, `npm create amplify`, AppSync/GraphQL) or Gen 1 (`amplify push`) patterns.

---

## 3. Tech Stack & Dependency Constraints

- **Framework:** Next.js (App Router, TypeScript strict mode) + Tailwind CSS
- **Hosting & Backend:** AWS Amplify Gen 3 (`amplify.jsonc`, `migrations/`, PostgreSQL 17, Better Auth, PostgREST Data API)
- **AI Drafting:** Amazon Bedrock via Amplify first-party integration (`BEDROCK_REGION` always injected; `BEDROCK_MODEL_ID` injected when a model ARN is pinned)
- **Client-Side Scanning Libraries:**
  - `fflate` **`>= 0.8.4`**: **never** pin `<= 0.8.3` (`CVE-2026-142183` ZIP64 central-directory entry-count DoS in `unzip`/`unzipSync`; also `CVE-2026-122146` affects `0.8.0–0.8.3` in `unzipSync`). Even on `0.8.4+`, enforce strict max entry count, max single-file size, and max total uncompressed byte caps.
  - `@contentauth/c2pa-web` (`^0.17.0`): replaces deprecated `c2pa` package; handle WASM/worker bundling cleanly inside Next.js.
  - `exifr`: browser-safe modular reader for IPTC (`trainedAlgorithmicMedia`), XMP, and EXIF tags.
  - `music-metadata` (`>= 13.9.0`): call `parseBlob(file)` in browser/worker bundles; **never** import Node-only `parseFile`.
  - PNG chunk parser: direct `file.slice()` + `DataView` for `tEXt`, `iTXt`, `zTXt`, and `caBX` chunks (no full pixel decoding just to inspect metadata).

---

## 4. Target Repository Layout

```text
/
├─ amplify.jsonc                  # Version-controlled Amplify Gen 3 config (NO secrets)
├─ migrations/                    # Immutable SQL migrations (tables + grants + RLS)
├─ seed.sql                       # Non-sensitive local dev seed data (optional)
├─ LICENSE                        # MIT (OSI-approved)
├─ public/
│  └─ sample-godot-project/       # Small CC0/self-authored planted fixture for / demo
├─ src/
│  ├─ app/
│  │  ├─ page.tsx                 # Landing + zero-login sample demo + folder/zip picker
│  │  ├─ scans/[id]/page.tsx      # Auth-gated review, lockfile diff & override UI
│  │  ├─ label/[slug]/page.tsx    # Public read-only Asset Ingredient Label
│  │  └─ api/disclosure/route.ts  # Server-side Bedrock disclosure drafter (rate-limited)
│  ├─ workers/
│  │  └─ scan.worker.ts           # Web Worker orchestrating bounded local scanning
│  ├─ lib/
│  │  ├─ scanner/                 # Pure TS modules (unit-testable outside React)
│  │  │  ├─ png-chunks.ts         # tEXt / iTXt / zTXt / caBX reader
│  │  │  ├─ iptc-xmp.ts           # exifr wrapper checking trainedAlgorithmicMedia
│  │  │  ├─ c2pa.ts               # @contentauth/c2pa-web WASM wrapper
│  │  │  ├─ audio-tags.ts         # music-metadata parseBlob wrapper
│  │  │  ├─ phash.ts              # SHA-256 + 9×8 greyscale pHash & Hamming distance
│  │  │  ├─ source-pairing.ts     # Export ↔ .aseprite/.kra/.psd/.blend matcher
│  │  │  ├─ context-hints.ts      # Suggestive folder/filename heuristics
│  │  │  ├─ runtime-ai.ts         # Live AI SDK/endpoint code scanner
│  │  │  ├─ lockfile.ts           # packaudit-lock.json parser, differ & exporter
│  │  │  ├─ zip-reader.ts         # Bounded fflate wrapper + traversal guards
│  │  │  ├─ coverage.ts           # Scan Coverage aggregator (checked vs. blind spots)
│  │  │  └─ classify.ts           # Deterministic status & Steam Tier 1/2 summary
│  │  ├─ amplify/                 # Client/server helpers + generated db types
│  │  └─ types.ts                 # Shared zod schemas & status enums
│  └─ tests/
│     ├─ fixtures/                # Normal PNG, ComfyUI PNG, IPTC PNG, truncated PNG,
│     │                           # stripped placeholder copy, bad zip (../ path)
│     ├─ scanner.test.ts          # Unit tests for all scanner modules + lockfile diff
│     └─ rls.test.ts              # 2-user + anon RLS isolation integration script
├─ PROJECT_OVERVIEW.md
└─ AGENTS.md
```

---

## 5. Amplify Gen 3 CLI Workflow (Exact Commands)

```bash
# Bootstrap local fullstack backend once in a fresh repo
# WARNING: local init / local backend add rewrite amplify.jsonc and drop comments/extra keys. Back up first!
aws amplifygen3 local init --type fullstack

# Start Docker Postgres/Auth/Data API + Next.js dev server
# (Injects AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY)
aws amplifygen3 local run

# Inspect local backend health & logs
aws amplifygen3 local status
aws amplifygen3 local logs --tail 200
aws amplifygen3 local logs --log-type database --follow
aws amplifygen3 local logs --log-type backend-access --tail 100

# Migrations (always include table + grants + RLS in one file)
aws amplifygen3 local migration create --description "create scans and labels"
aws amplifygen3 local migration apply
aws amplifygen3 local migration list

# Seed & generate TypeScript database types
aws amplifygen3 local backend seed
aws amplifygen3 local gen-types --output-file src/lib/amplify/db.types.ts

# Environment variables & secrets (pipe secrets via stdin; always pass --secret!)
aws amplifygen3 var set KEY value -e preview
printf %s "$SECRET" | aws amplifygen3 var set SECRET_KEY --secret -e preview

# Connect Amazon Bedrock integration (MUST run for BOTH preview AND production!)
aws amplifygen3 integration connect bedrock --name packaudit-bedrock --arn "<MODEL_OR_PROFILE_ARN>" -e preview
aws amplifygen3 integration connect bedrock --name packaudit-bedrock --arn "<MODEL_OR_PROFILE_ARN>" -e production

# Deploy (default target is preview)
aws amplifygen3 deploy
aws amplifygen3 deploy --env production   # Always ask user confirmation first!

# Wake a paused free-tier backend after 7 days of inactivity
aws amplifygen3 backend resume
```

**CLI gotchas to remember:**
- Run local backend tests via `aws amplifygen3 local run`, not bare `next dev`, so backend URL and publishable key env vars are injected.
- Re-running `aws amplifygen3 var set` on an existing secret **without `--secret`** silently downgrades it to plaintext. Merged env + integration variables are capped at **4 KB per environment**.
- Ask for explicit user confirmation before running `aws amplifygen3 deploy --env production` or deleting any app, environment, integration, or domain.
- Any AWS Marketplace-backed Bedrock model must be invoked once in the Bedrock console playground first because the scoped runtime role lacks `aws-marketplace:Subscribe`.

---

## 6. Coding & Security Rules

### A. Database, Migrations & RLS (Strict)
1. **Immutable migrations:** Never edit an already-applied migration file (`checksum_mismatch`). Always create a new migration.
2. **Owner column is `text`, not `uuid`:**
   ```sql
   owner_id text not null default auth.uid() references auth."user"(id) on delete cascade
   ```
   Index `owner_id` on every user-owned table.
3. **RLS + Grants in the same migration:** Always enable RLS (`alter table ... enable row level security;`), wrap `auth.uid()` in `(select auth.uid())`, include a `select` policy alongside every `update` policy (otherwise PostgREST silently returns `200` and `[]`!), and include both `using` and `with check` on `update` policies so owners cannot reassign rows.
4. **Column-level grants:** Grant `authenticated` only mutable columns. Never allow clients to overwrite `owner_id`.
5. **Lock down `anon`:** `anon` gets **zero** access to `public.scans` and `public.scan_assets`. On `public.published_labels`, grant `anon` `select` **only** on safe public columns (`slug`, `project_title`, `engine_hint`, `public_summary`, `published_at`) with policy `using (is_published = true)`. Never expose `owner_id`, internal scratch paths, or unpublished labels.
6. **Never use `using (true)`** on any private or write policy.

### B. Client-Side Scanner & Web Workers
1. **Ignore engine/cache directories by default:** `.godot/`, `.import/`, `Library/`, `Temp/`, `Obj/`, `.git/`, `node_modules/`, `dist/`, `build/`.
2. **Scan source folders, not compiled exports** (`.pck`/`.exe`).
3. **Memory & concurrency bounds:** Slice file headers instead of loading multi-GB files into memory; cap concurrent `createImageBitmap()` calls at 2–4.
4. **Zip safety:** Reject archives exceeding max entry count, max single-file bytes, or max total uncompressed bytes; reject path-traversal entries (`..` or leading `/`).
5. **Browser picker UX:** Use `showDirectoryPicker()` on desktop Chromium; fall back to `<input type="file" webkitdirectory>` and `.zip`. Show a clear note above the picker stating that browsers display an "Upload" confirmation prompt even though files are parsed locally and not uploaded.
6. **Honest coverage & errors:** Never abort a whole scan on one corrupt/truncated file. Record a per-file warning inside `coverage.ts` so every blind spot stays visible in the **Scan Coverage box**.

### C. Amazon Bedrock & `/api/disclosure`
1. Authenticate callers (or strictly rate-limit and cache the single public sample fixture).
2. Validate payloads strictly with `zod` (max body size well below Amplify's 6 MB ceiling, enum statuses only, no raw file bytes, no untrusted free-form prompt injection concatenated into system prompts).
3. Read `BEDROCK_MODEL_ID` and `BEDROCK_REGION` from the connected integration. Never hardcode AWS access keys.
4. Format outputs strictly around Valve's Steamworks Content Survey split (**Pre-Generated** vs. **Live-Generated** + guardrails reminder), clearly stating output is an editable draft and not legal advice.

### D. Git, Config & Secrets Hygiene
- **Commit:** `amplify.jsonc`, `migrations/`, `seed.sql` (non-sensitive only), `LICENSE`, source code, `public/sample-godot-project/`.
- **Never commit:** `.amplify/`, `.secrets/`, `amplify.local.json`, `.env*.local`, real user project exports.
- **Never store secrets in `amplify.jsonc`**. Use `aws amplifygen3 var set --secret`.

---

## 7. Pre-Deploy & Definition-of-Done Verification Loop

Before marking any non-trivial change complete, run and report:
1. **Static checks:** `tsc --noEmit`, lint, and `next build` succeed cleanly.
2. **Scanner fixture tests (`scanner.test.ts`):** Normal PNG, ComfyUI PNG (`tEXt`/`iTXt`/`zTXt`), IPTC `trainedAlgorithmicMedia` PNG, truncated/corrupted PNG (warning, no crash), stripped placeholder match, export↔source pairing, runtime AI code regex, `packaudit-lock.json` added/modified/unchanged diffing, coverage totals, and zip entry-count / path-traversal rejection.
3. **Migration check:** `aws amplifygen3 local migration list` shows zero pending migrations.
4. **2-User + `anon` RLS test (`rls.test.ts`, mandatory after any DB/auth change):**
   - User A reads/writes own scan (`1` row); User B gets `0` rows; `anon` gets `0` rows (or `42501`).
   - User A updates own row with `SELECT` + `UPDATE` policies returning updated row (never silent `[]`).
   - Cross-user `update` and `owner_id` reassignment fail.
   - `anon` reads `is_published = true` label (without `owner_id` or internal paths) and gets `0` rows for `is_published = false`.
5. **6-Item Cloud Release Check:**
   - [ ] `aws amplifygen3 help` verified on CLI `2.44.8+`.
   - [ ] Bedrock integration connected **with pinned model ARN** on **both** `preview` and `production`.
   - [ ] Live `preview` smoke-tested (sample demo, auth, lockfile export, Bedrock draft) before promoting to `production`.
   - [ ] Final `production` URL tested in an **incognito browser** (zero login, clean load, fast response).
   - [ ] Client-side scanning + static sample fixture keep usage well within Basic tier (`1M` CDN requests, `100 GB` transfer, `100 BCU-hrs`, `1 GB` DB/branch).
   - [ ] Rules-tab checklist satisfied: public reachable URL, Agent Toolkit `aws-amplify` skill proof, OSI `LICENSE` + README, `<3 min` public video (incl. any required spoken mention), `500+ word` Builder Center article tagged `#workplace-efficiency`.

---

## 8. Do Not Do These Things
- Do not migrate away from AWS Amplify Gen 3 or mix Gen 2 (`ampx`) commands.
- Do not add pixel-based or audio-based AI detection/classifier models (no Transformers/ONNX heuristics or "AI % score" UI).
- Do not upload raw user images, audio, or source files to S3 or Next.js API routes.
- Do not hardcode credentials or commit `.secrets/` / `amplify.local.json`.
- Do not swallow RLS errors, use `using (true)` on private tables, or return mock data on auth failure.
- Do not claim "100% AI detection" or "legally compliant" in UI copy, docs, or Bedrock prompts.

## 9. Writing Style & Copy Rules
- Do not use em dashes (`—`) anywhere in UI copy, code comments, documentation, commit messages, or generated Bedrock prose. Use commas, periods, colons, parentheses, or short hyphens instead.
- Write in plain, direct, human-like language. Avoid robotic filler, buzzwords, or overly formal phrasing.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
