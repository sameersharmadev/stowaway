# PackAudit - Project Overview

> Pre-launch AI disclosure & asset-hygiene linter for indie game projects. Combines **client-side binary/code scanning**, a **lockfile-style asset ledger (`packaudit-lock.json`)**, and **honest scan-coverage reporting**, running locally in the browser with an AWS Amplify Gen 3 backend.

---

## 1. Problem & Positioning

Indie game teams often slip up before launch: a forgotten ComfyUI PNG with embedded workflow metadata stays in `assets/`, a rough AI placeholder gets copied out of `concept_ai/` into a shipped scene, or a stray runtime LLM/TTS API call stays wired in code. Then teams scramble to fill out Valve's Steamworks Content Survey with vague wording that erodes player trust.

### What PackAudit IS
- A **zero-install web app** where developers select a game **source project folder** (or a bounded `.zip` fallback) to catch accidental AI artefacts, track every asset's declared origin via `packaudit-lock.json`, and draft specific Steam disclosure copy before launch.
- **Workflow-neutral:** artists and developers stay in Godot, Unity, Aseprite, Krita, Blender, or Photoshop.
- Built around **asset accounting + honest triage states**, never black-box "AI detector" scores.

### What PackAudit IS NOT
- Not an AI lie detector or pixel/audio classifier (no "94% AI" verdicts).
- Not legal advice or a formal Valve/Steam compliance guarantee.
- Not a licence/copyright (`CC-BY-NC`, SPDX) auditor in v1 (intentionally excluded to keep the AI-disclosure workflow focused and reliable).

### Why This Matters Now (Late 2026 Context)
- **Steam's volume and disclosure wave:** Through December 29, 2026, Steam saw about **35,730 new releases** (up **69.1%** from ~21,130 in 2025), and roughly **44.4%** (~15,860) carried an AI disclosure (Inven Global / SteamDB figures).
- **Valve's revised Content Survey (January 2026):** Focuses on **player-consumed** generative AI in two buckets, not behind-the-scenes efficiency tools such as coding assistants:
  1. **Pre-Generated Content:** AI assets that ship with the game (textures, sprites, UI, 3D models, audio, voice, dialogue, localisation). Store capsule art and marketing assets are also player-facing and widely scrutinised.
  2. **Live-Generated Content:** AI generated while the game runs (NPC LLM chat, runtime images, live TTS), which additionally requires stating **guardrails** against illegal content (and handling paid external services through Steam-supported payment methods).
- **Real placeholder leaks hurt trust:** After *Crimson Desert* launched on March 19, 2026, players spotted AI-generated 2D props that Pearl Abyss said were early placeholders meant to be replaced; the studio apologised on March 22, began an asset audit, and added a Steam disclosure.
- **Player scrutiny is high:** In GameDiscoverCo's July 2026 survey of ~3,800 core Steam fans, **44%** said they read AI disclosures in detail, **45%** glance at them, about **31%** react negatively (**8%** won't buy), and only **17%** believe developers fully disclose.

---

## 2. How PackAudit Differs From Existing Tools (2026 Landscape)

| Category | Existing Tools | Gap PackAudit Fills |
|---|---|---|
| **Disclosure questionnaires** | **Ravy** (free verdict; $39 one-time/game paste-ready pack, policy `v2026-01-17`) | No file scanning; relies entirely on manual memory |
| **Engine-locked tagging** | **Unity AI** (Unity 6+ open beta, May 2026) | Only tags assets created inside Unity's own generators; misses ComfyUI, Midjourney, ChatGPT, and Godot/Unreal |
| **Metadata CLIs / single-file checks** | `c2patool`, Content Credentials Verify, `exiftool` | No repo-wide placeholder matching, source pairing, lockfile diff, or Steam drafting |
| **DIY provenance scripts** | Hand-rolled `ASSET_PROVENANCE.md` / JSON hash manifests | No zero-install UI, scan coverage report, or shareable public player label |
| **Enterprise AI-BOMs** | CycloneDX ML-BOM, SPDX AI Profile | Built for enterprise ML/security teams, not indie sprites, audio, and Steam surveys |
| **Player-side extensions** | Store-page AI tag filters/warnings | Only reads already-published Steam tags; doesn't audit builds pre-launch |

---

## 3. Hackathon Target & Submission Checklist

- **Event:** AWS Builder Center *Amplify Your Ideas* Hackathon
- **Category (attach exactly one hashtag):** `#workplace-efficiency`
- **Deadline:** January 15, 2027, 11:59 PM PST (**January 16, 2027, 1:29 PM IST**)
- **Participants:** 6,200+ registered (as of Dec 30, 2026)
- **Prizes:** 10 winners (2 per category: $15,000 Champion / $5,000 Runner-up, plus $5,000 AWS credits each)
- **Judging Rubric (25% each):** Technical Innovation & Originality · Craft & Execution · Usefulness & Impact · Creativity & Storytelling
- **Results:** Week of February 22, 2027

### Mandatory Deliverables (verify against the full Rules tab)
1. **Live public URL** deployed on AWS Amplify Gen 3 free Basic tier (kept reachable throughout judging).
2. **AWS Agent Toolkit proof** showing installation & usage of the `aws-amplify` skill (`aws agent-toolkit add-skill --skill-name aws-amplify`).
3. **Public GitHub repo** with an **OSI-approved licence** (e.g., MIT) and reproducible README.
4. **Demo video** (under 3 minutes, public on YouTube or Vimeo; include any **spoken mention** required in the full Rules tab).
5. **Builder Center article** (500+ words) covering the problem, honest *"aha"* moment (deliberately rejecting flaky pixel AI detectors in favour of a lockfile-style asset ledger + Scan Coverage box), builder tip, what to improve next, running cost, and all links, tagged `#workplace-efficiency`.

---

## 4. Core v1 Scope (3-Layer Accounting Architecture)

Instead of pretending to detect AI from pixels alone, PackAudit layers **automated metadata sweeping**, **project context checks**, and **lockfile-style hash accounting**:

### Layer 1: Wider Local Metadata Sweep (Web Worker)
- **PNG chunks** (`tEXt`, `iTXt`, `zTXt`, `caBX`): ComfyUI `prompt`/`workflow`, Automatic1111 `parameters`, and generator hints via direct `file.slice()` + `DataView`.
- **C2PA Content Credentials:** `@contentauth/c2pa-web` WASM reader (supports OpenAI, Firefly, Gemini, etc.).
- **IPTC / XMP / EXIF tags:** `exifr` checks for `trainedAlgorithmicMedia` (IPTC digital source type) and generator strings (e.g., raw Midjourney downloads before re-saving).
- **Audio tags:** `music-metadata` (`parseBlob`) for `.ogg`, `.wav`, `.mp3`, `.flac`.

### Layer 2: Project-Context & Code Checks
- **Placeholder leak matching:** SHA-256 exact match + lightweight 9×8 greyscale perceptual hash (`createImageBitmap` + `OffscreenCanvas`) comparing scratch folders (`temp/`, `concept_ai/`, `placeholders/`) against shipped asset folders.
- **Suggestive folder/filename heuristics:** Soft flags for folders named `ai_drafts/`, `midjourney/`, `comfy/`, `suno/`, `elevenlabs/`, etc.
- **Source-to-export pairing:** Pairs shipped exports (`.png`, `.ogg`, `.wav`, `.glb`) with editable authoring files (`.aseprite`, `.kra`, `.psd`, `.blend`) by relative path or basename.
- **Live runtime AI code scan:** Scans `.gd`, `.cs`, `.ts`, `.js`, `.py`, `.cpp` for runtime generative AI SDK imports and API endpoints (OpenAI, Anthropic, Gemini, ElevenLabs, Ollama, Bedrock, etc.).

### Layer 3: Tracked Asset Ledger (`packaudit-lock.json`)
- Works like `package-lock.json`, but for game assets: stores every shipped file's project-relative POSIX path, **SHA-256 hash**, and declared origin (`human`, `ai-gen`, `ai-edited`, `third-party`, `exempt`) plus an optional note.
- On subsequent scans, PackAudit diffs the project against the uploaded/stored lockfile and highlights **every new or modified file hash** that has not yet been reviewed, so stripped, watermark-free, or Midjourney outputs still surface for explicit sign-off instead of slipping silently into a release.
- Developers export the updated `packaudit-lock.json` to commit straight into Git.

### Core UX & Cloud Features
- **Zero-login sample demo on `/`:** One-click **"Try Sample Godot Project"** button runs the real Web Worker scanner on a planted mini-repo in ~2 seconds (ComfyUI PNG, IPTC-tagged image, stripped placeholder leaked from `concept_ai/`, runtime AI script, paired `.aseprite` export, `UNVERIFIED` asset, and a sample `packaudit-lock.json` diff).
- **Scan Coverage Box (always visible beside results):** Shows *what was checked* vs. *what could not be verified* (e.g., skipped JPEGs, unverified assets with no tag and no source pair, missing scratch folders, corrupted files). Never displays a deceptive "100% clean" badge.
- **Better Auth + Private Workspaces:** Signed-in users save compact JSON scan digests and lockfile baselines to PostgreSQL 17, strictly isolated per account via Row-Level Security (RLS).
- **Public "Asset Ingredient Label" (`/label/[slug]`):** Shareable, read-only transparency card for Steam/itch.io pages showing aggregate counts, declared categories, scan-coverage stats, and disclosure copy. Zero private file paths, scratch assets, or `owner_id` exposed.
- **Grounded Steamworks Disclosure Drafter (`/api/disclosure`):** Calls **Amazon Bedrock** via Amplify Gen 3's scoped IAM integration with **only the structured JSON summary** (never raw bytes) to produce copy-paste **Pre-Generated**, **Live-Generated (+ guardrails prompt)**, and player-facing store blurb drafts.

### Explicit v1 Non-Goals
- No pixel-based or audio-based AI detection/classifier models (deliberately excluded due to high false-positive rates on stylised/pixel game art and extra client bundle weight).
- No licence-clash / `CC-BY-NC` / SPDX auditing in v1.
- No binary unpacking of compiled `.pck`, `.exe`, or Unity build bundles (scan source project folders instead).
- No automatic GitHub App / PR webhook bots or desktop installers.
- No claim of decoding invisible pixel/audio watermarks (e.g., SynthID; Google's Verify AI API is allowlist-only and image-only as of December 2026).

---

## 5. Honest Asset Status Taxonomy

| Status | Meaning | Counts Toward Unreviewed? |
|---|---|---|
| `FLAGGED_METADATA` | Embedded AI generation tag found (ComfyUI, A1111, C2PA AI action, or IPTC `trainedAlgorithmicMedia`). | Yes (until resolved) |
| `FLAGGED_PLACEHOLDER` | Exact SHA-256 or perceptual-hash match to a file in a scratch/placeholder folder. | Yes (until replaced/declared) |
| `FLAGGED_RUNTIME_AI` | Code file references a live generative AI SDK or endpoint. | Yes (until confirmed/exempted) |
| `HINT_CONTEXT_PATH` | Suggestive folder/filename (e.g., `ai_drafts/`, `midjourney/`). | Yes (soft review) |
| `LOCK_CHANGED` | File hash is new or modified relative to the loaded `packaudit-lock.json`. | Yes |
| `SOURCE_PAIRED` | Matching editable source file (`.aseprite`, `.kra`, `.psd`, `.blend`) found in project. | No (unless flagged above) |
| `UNVERIFIED` | No AI tag, no scratch match, no lockfile entry, and no paired source file. | Yes (needs manual tag) |
| `USER_DECLARED_HUMAN` | Explicitly confirmed human-made in review / `packaudit-lock.json`. | No |
| `USER_DECLARED_AI` | Explicitly marked AI-generated or AI-edited (Pre-Gen or Live-Gen). | No |
| `DISMISSED_EXEMPT` | Marked editor-only / false positive with optional note. | No |

### Known Limitations (Stated Openly in UI & Article)
- Re-saving, converting to WebP/JPEG, taking screenshots, or running `--disable-metadata` strips PNG text chunks, IPTC tags, and C2PA manifests.
- Not every generator attaches C2PA (e.g., Midjourney uses unsigned IPTC metadata rather than C2PA).
- Invisible watermarks (SynthID) cannot be decoded purely client-side in a browser without allowlisted APIs.
- Heavy cropping or repainting of a placeholder can evade a simple 9×8 perceptual hash.
- `packaudit-lock.json` is an **accounting ledger for honest teams**. It ensures nothing enters a build unreviewed, not that a dishonest actor cannot mislabel an entry.

---

## 6. Architecture (AWS Amplify Gen 3 Native)

```text
Browser (Client-Side Only, 0 MB raw game asset upload)
  ├─ Folder / Zip Picker (showDirectoryPicker | webkitdirectory | bounded fflate)
  ├─ Zero-login Sample Godot Fixture (/public/sample-godot-project/)
  ├─ Web Workers (bounded concurrency: 2–4 image bitmaps at a time)
  │    ├─ Layer 1: PNG chunk parser + C2PA WASM + exifr (IPTC/XMP) + music-metadata
  │    ├─ Layer 2: SHA-256 + 9×8 pHash + context hints + source pairing + AI code scan
  │    └─ Layer 3: packaudit-lock.json hash diff engine
  └─ Review UI + Scan Coverage Box + Lockfile Export
           │
           │  Compact JSON scan digest only (a few KB)
           ▼
AWS Amplify Gen 3 (Basic Plan, $0/month)
  ├─ Next.js App Router (hosting + SSR + API routes)
  ├─ Managed Better Auth (sessions & sign-in)
  ├─ PostgREST-compatible Data API (RLS enforced by default)
  ├─ Managed PostgreSQL 17
  │    ├─ public.scans (private per owner via RLS)
  │    ├─ public.scan_assets (per-file status, hashes, overrides)
  │    └─ public.published_labels (sanitised read-only public columns)
  └─ First-party Amazon Bedrock integration (scoped IAM, pinned model)
       └─ /api/disclosure: structured JSON → Steam disclosure drafts
```

### Free-Tier Safety (Amplify Basic Plan, $0/month)
- **Allowances:** 25 apps (2 environments each), 2 backends, **5 vCPU-hrs** hosting compute (incl. builds), **400 GB-hrs** memory, **100 BCU-hrs** per backend (not shared; idles after ~5 min, pauses after 7 days unused until `aws amplifygen3 backend resume`), **1 GB-month** DB storage per backend (not shared), **100 GB** data transfer, **1M CDN requests**.
- **Fixed quotas:** 60s server request limit, 2 GB server function memory, 6 MB server request body limit.
- Client-side scanning keeps large folders off the server completely; rate-limiting + caching `/api/disclosure` prevents Bedrock/BCU drain during judging. Note that Basic pauses resources rather than billing Amplify overages (though separate AWS services like Bedrock or logs above free tiers bill normally).

---

## 7. Database Schema Summary (PostgreSQL 17)

- **`public.scans`**: `id` (`uuid` PK), `owner_id` (`text` default `auth.uid()` FK → `auth."user"(id)` cascade), `project_name`, `engine_hint` (`godot` | `unity` | `other`), `summary_counts` (`jsonb`), `coverage_stats` (`jsonb`), `lockfile_baseline` (`jsonb` nullable), `disclosure_draft` (`jsonb`), `created_at`, `updated_at`.
- **`public.scan_assets`**: `id` (`uuid` PK), `scan_id` (FK → `scans.id` cascade), `owner_id` (`text` default `auth.uid()`), `relative_path` (POSIX relative only), `sha256` (`text`), `asset_kind` (`image` | `audio` | `code` | `model` | `other`), `status` (`text` enum check), `evidence` (`jsonb`), `paired_source_path` (`text` nullable), `declared_origin` (`text` nullable), `override_note` (`text` nullable), `updated_at`.
- **`public.published_labels`**: `id` (`uuid` PK), `scan_id` (FK → `scans.id` cascade), `owner_id` (`text` default `auth.uid()`), `slug` (`text` unique), `project_title`, `engine_hint`, `is_published` (`boolean` default `false`), `public_summary` (`jsonb`: aggregate counts, coverage metrics, declared categories, and Steam disclosure text only; zero private paths or `owner_id`), `published_at`.

---
