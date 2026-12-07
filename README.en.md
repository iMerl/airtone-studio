# AirTone Studio

> **Standalone / intranet audio production & distribution workstation** — smart mastering, AeroTone timbre enhancement, stem separation, offline lyrics transcription, AI music forensics and global DSP distribution

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

![Version](https://img.shields.io/badge/version-0.3.0-amber)
![Architecture](https://img.shields.io/badge/architecture-B%2FS-amber)
![Stack](https://img.shields.io/badge/stack-TypeScript-amber)
![License](https://img.shields.io/badge/license-EULA%20v1.0.0-amber)
![Platform](https://img.shields.io/badge/platform-Desktop%20%7C%20Intranet-amber)

---

## Overview

AirTone Studio is built for AIGC creators, MCNs and independent musicians, covering the full **produce → QC → distribute** pipeline: upload, smart mastering, AeroTone physical timbre enhancement, Demucs stem separation, offline lyrics transcription, AI music forensics with watermark cleanup, and a global DSP release workflow integrated with Melosian Workplace.

The B/S architecture supports both a local single-machine mode and intranet multi-user collaboration. The desktop build ships as a single binary with no external runtime dependencies.

- **Copyright**: Melosian Creation (software)
- **Distributor**: IMERL NETWORK LIMITED
- **License**: EULA v1.0.0 (local single-machine use; no redistribution or SaaS)
- **Design language**: Sony Industrial · Amber `#f59e0b`

---

## Downloads & Links

| Channel | URL |
|------|------|
| GitHub repository | https://github.com/iMerl/airtone-studio |
| GitHub Releases (installers) | https://github.com/iMerl/airtone-studio/releases |
| GitHub Pages (site mirror) | https://imerl.github.io/airtone-studio/ |
| Official download page | https://airtone.melosian.com/download.html |

- Current version: **v0.3.0** (macOS Apple Silicon build published; Windows build on demand)
- The official `version.json` is the authoritative update manifest; GitHub Releases is a mirror channel
- The [airtone.melosian.com](airtone.melosian.com) folder is published to GitHub Pages via [.github/workflows/pages.yml](.github/workflows/pages.yml)

---

## Tech Stack

| Layer | Choice |
|------|----------|
| **Backend** | NestJS 11 + Fastify |
| **Frontend** | React 19 + Vite 6 · React Router 7 |
| **Styling** | Tailwind CSS v4 · Radix UI · Framer Motion · lucide-react |
| **Shared types** | Zod DTOs · `@airtone/shared` (built with tsup) |
| **Job queue** | BullMQ (`redis` mode); `memory` mode for desktop/single-machine runs processors in-process |
| **Persistence** | SQLite (`sql.js` · WASM, no native ABI dependency) · TypeORM migrations |
| **DSP engine** | Pure-TS DSP (RBJ biquad / compressor / limiter / IR convolution / EBU R128 / de-esser) + FFmpeg |
| **Stem separation** | Meta HT-Demucs (`onnxruntime-node`, fp32 local inference, no Python) |
| **Lyrics transcription** | Xenova Transformers.js + Whisper ONNX INT8 (WASM SIMD, local) |
| **Music forensics** | 7 acoustic feature groups (HF roll-off, stereo coherence, transient microtiming, structural repetition, loudness dynamics, edge fade, container metadata) |
| **Distribution** | Melosian Workplace API via backend proxy (credentials never leave the machine) |
| **Realtime** | WebSocket (live task progress) |
| **Build orchestration** | Turborepo · pnpm workspaces |
| **Desktop packaging** | `@yao-pkg/pkg` single binary (macOS / Windows) |
| **EULA** | EULA v1.0.0 · localStorage + version-bound confirmation |

---

## Requirements

| Dependency | Minimum |
|------|----------|
| Node.js | `>= 22.0.0` |
| pnpm | `>= 9.5.0` |
| FFmpeg | On PATH, or explicitly set in `.env` |

---

## Monorepo Layout

```
airtone-studio/
├── apps/
│   ├── api/                   # NestJS backend (:4000 · BullMQ + SQLite + FFmpeg)
│   │   ├── src/
│   │   │   ├── dsp/           # Pure-TS DSP: mastering / aerotone / demucs / forensics / cleanup
│   │   │   ├── database/      # TypeORM data-source + migrations
│   │   │   └── modules/       # mastering / aerotone / stem / lyrics / forensics
│   │   │                      # distribution / app-info / license / queue / realtime ...
│   │   └── .env.example
│   ├── web/                   # React frontend (:4001)
│   │   └── src/
│   │       ├── components/    # AppLayout · EulaModal · UpdateChecker · DropZone ...
│   │       ├── contexts/      # Theme / Settings / ApiKey / License / Distribution
│   │       ├── i18n/          # zh / en / ja dictionaries
│   │       └── pages/         # Dashboard / Mastering / AeroTone / Stem / Lyrics
│   │                          # Forensics / Distribution / Tasks / Settings
│   └── model/                 # Demucs model dir (htdemucs.onnx, runtime asset, gitignored)
├── packages/
│   └── shared/                # Zod DTOs · shared types
├── airtone.melosian.com/      # Marketing site (also published to GitHub Pages)
├── scripts/                   # Dev / selftest / desktop packaging scripts
├── tools/                     # License key generation tooling (internal)
├── docs/                      # PRDs · architecture · distribution design docs
└── .github/workflows/         # GitHub Pages deployment workflow
```

---

## Quick Start

### 1. Install dependencies

```bash
pnpm install
```

> `postinstall` runs [scripts/patch-deps.cjs](scripts/patch-deps.cjs) to patch `ioredis-mock` / `bullmq` so BullMQ Lua scripts work in `memory` mode.

### 2. Configure environment

```bash
cp apps/api/.env.example apps/api/.env
```

Key settings (see [apps/api/.env.example](apps/api/.env.example)):

| Variable | Description | Default |
|------|------|--------|
| `PORT` | API port | `4000` |
| `AIRTONE_DATA_DIR` | Data root (SQLite + uploads + outputs) | `{WORKSPACE}/workspace/data` |
| `BULLMQ_MODE` | Queue mode: `memory` / `redis` | `memory` |
| `AIRTONE_API_KEY` | Intranet API key (empty = no auth) | — |
| `FFMPEG_PATH` / `FFPROBE_PATH` | FFmpeg binaries (empty = PATH lookup) | — |
| `AIRTONE_UPDATE_GITHUB_REPO` | `owner/repo` to use GitHub Releases as update source | — |

#### Download the stem model (required only for Stem Separation)

```bash
mkdir -p apps/model
curl -L -o apps/model/htdemucs.onnx \
  https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/main/htdemucs.onnx
```

> `apps/model/` is gitignored; desktop packaging bundles the model as a runtime asset.

### 3. Start development

```bash
# Full stack (API :4000 + Web :4001, Ctrl-C stops both)
pnpm dev

# API only (launcher injects onnx PATH, builtin models and shared env)
pnpm dev:api

# Web only (Vite proxies /api → :4000)
pnpm dev:web
```

**Endpoints**:

- Web UI: `http://127.0.0.1:4001`
- API: `http://127.0.0.1:4000/api`
- WebSocket progress: `ws://127.0.0.1:4000/task-progress`
- Status / self-test: `pnpm status` · `pnpm selftest-once`

> ⚠️ Do not start the API with `nest start --watch` or `turbo run dev --parallel`. Lyrics transcription requires `AIRTONE_BUILTIN_MODELS_DIR`, the onnxruntime DLL `PATH` and `NODE_PATH` injections, all handled by [scripts/launch-api-wrapper.cjs](scripts/launch-api-wrapper.cjs).

### 4. First-run EULA

AirTone Studio is governed by **EULA v1.0.0**:

- A full-screen EULA appears on first launch
- You must scroll to the bottom and tick the consent checkbox
- Acceptance is stored in localStorage (`airtone.eula.accepted`, bound to the version)
- Bumping the EULA version re-prompts all users on next launch

To revoke: **Settings → About → Revoke consent and restart**.

---

## Modules

### Audio Pipeline

| Module | Route | Description |
|------|------|------|
| **AeroTone** | `/aerotone/create` | 6-stage DSP chain: pre-amp → RBJ 4-band EQ → tape warmth → de-esser → tube saturation → IR convolution |
| **Smart Mastering** | `/mastering/create` | Preset + target platform → EBU R128 loudness alignment + true-peak limiting + metadata strip |
| **Stem Separation** | `/stem/create` | Local Demucs inference → drums / bass / other / vocals WAV |
| **Lyrics Transcription** | `/lyrics/create` | Offline Whisper transcription → LRC / SRT / VTT / JSON / TXT |
| **AI Music Forensics** | `/forensics/create` | 7 acoustic feature groups → suspicion score, confidence and evidence |
| **Watermark Cleanup** | `/forensics/cleanup` | Auto/manual narrowband beep detection + spectral repair |
| **Tasks** | `/mastering/tasks` · `/tasks/:id` | Status, downloads, preview and reports |

### Distribution

Integrated with Melosian Workplace. All upstream calls go through the backend proxy; credentials and business data are persisted locally with ID mappings.

| Sub-module | Route | Description |
|------|------|------|
| **Account** | `/distribution/account` | Workplace account linking and connection status |
| **Quota & recharge** | `/distribution/quota` | Quota lookup, recharge redirect, transaction export |
| **Revenue** | `/distribution/revenue` | Revenue and settlement views |
| **Entities** | `/distribution/entities` | Artist / label / publisher entities with DSP profile sync |
| **Releases** | `/distribution/releases` | Drafts and review/distribution progress |
| **New release** | `/distribution/release/new` | 4-step workflow: core identification → metadata & entities → asset upload → submit & review |
| **YouTube whitelist** | `/distribution/youtube-whitelist` | Submit and track whitelist requests |
| **Notifications** | `/distribution/notifications` | Review, delivery and system notifications (unread badge) |

**Progress semantics**: the progress bar follows the upstream MMD state (`offline → ready → approval → locked → delivering → distributed → live`) and falls back to the local track only on failure or when no upstream state exists.

### System

- **Settings**: directories / DSP engine / theme / notifications / data maintenance / about (EULA versioning + update check)

---

## Core Modules in Depth

### Mastering

- Chain: 3-band EQ → compressor → de-esser → high-shelf air → EBU R128 loudnorm → true-peak limiting → metadata strip
- v0.3.0 fixes loudness calculation, adds 4 mastering presets, batch audio uploads and live task progress
- BullMQ async scheduling with WebSocket progress
- Implementation: [mastering-chain.ts](apps/api/src/dsp/mastering-chain.ts) · [lufs.ts](apps/api/src/dsp/lufs.ts) · [deesser.ts](apps/api/src/dsp/deesser.ts)

### AeroTone

1. Pre-amp gain + soft clipping
2. RBJ BiQuad 4-band parametric EQ
3. Tape warmth (low-frequency THD + 15 kHz roll-off)
4. De-esser (5 kHz+ split with envelope reduction)
5. Tube saturation (even harmonics + soft limiting)
6. IR convolution (CC0 real cabinet impulses, off by default)

### Stem Separation

- Meta HT-Demucs fp32, pure-TS inference (no Python)
- Chunked overlap-add inference for long tracks
- Outputs 4 stem WAVs plus the original backup
- Implementation: [demucs.ts](apps/api/src/dsp/demucs.ts) · [modules/stem](apps/api/src/modules/stem)

### Lyrics Transcription

- Fully local ASR (Transformers.js + Whisper ONNX INT8, WASM SIMD)
- Built-in Tiny / Base models; other sizes can be downloaded or imported
- Timestamped LRC / SRT / VTT / JSON / TXT
- 20 languages (including Latin American Spanish and Brazilian Portuguese) plus auto-detect
- Prefers `vocals.wav` from stem separation for better accuracy

### Forensics & Cleanup

- 7 signals: `hf_rolloff` / `stereo_coherence` / `transient_microtiming` / `structure_repetition` / `loudness_dynamics` / `edge_fade` / `container_meta`
- Outputs `suspicion`, confidence and a `human_leaning / inconclusive / ai_leaning` lean; evidence only, not an authorship determination
- `quick` and `full` analysis modes
- Cleanup supports `auto_narrowband` and `manual_region` spectral repair

### Distribution Integration

- Backend proxy for the Workplace API; credentials never pushed upstream or exposed to the frontend
- Entities bind to canonical entities via `canonical_id`; DSP profiles live in `notes.dsp`
- ACR content-match alerts, per-track audio upload, batch credits and genre inheritance
- Pre-submit QC: track count, store rules, declarations and cover validation

### EULA (v1.0.0)

- Dual condition: scrolled to bottom + consent checked
- Versioned record `{ version, acceptedAt, signature }` with signature verification
- Constants: [eula.ts](apps/web/src/constants/eula.ts) · Hook: [useEula.tsx](apps/web/src/hooks/useEula.tsx)

### Diagnostics

Deterministic DSP verification: fixed `seed=12345` white noise through the DSP chain compared against MD5 anchors.

```bash
pnpm selftest
```

---

## Routes (Web UI)

```
/                                      → /dashboard
/dashboard                             → Overview
/mastering/create                      → Smart Mastering
/mastering/tasks                       → Mastering task list
/mastering/tasks/:taskId               → Mastering task detail
/aerotone/create                       → AeroTone
/stem/create                           → Stem Separation
/lyrics/create                         → Lyrics Transcription
/forensics/create                      → AI Music Forensics
/forensics/tasks                       → Forensics task list
/forensics/tasks/:taskId               → Forensics task detail
/forensics/cleanup                     → Watermark Cleanup
/tasks/:taskId                         → Generic task detail
/distribution/account                  → Distribution account
/distribution/quota                    → Quota & recharge
/distribution/revenue                  → Revenue
/distribution/entities                 → Entities
/distribution/releases                 → Releases
/distribution/releases/:id             → Release detail
/distribution/release/new              → New release (4-step workflow)
/distribution/youtube-whitelist        → YouTube whitelist
/distribution/notifications            → Notifications
/settings                              → Settings
*                                      → 404 Not Found
```

Entry: [App.tsx](apps/web/src/App.tsx), with `RouteErrorBoundary` to prevent blank pages on render errors.

---

## Common Commands

```bash
# ================ Development ================
pnpm dev                 # Full stack (API :4000 + Web :4001)
pnpm dev:api             # API only (launcher-injected env)
pnpm dev:web             # Web only
pnpm status              # Process + ports + models + selftest summary
pnpm stop                # Clean shutdown (verifies ports released)

# ================ Build / check ================
pnpm build               # Full build (shared → api → web)
pnpm typecheck           # Type checking
pnpm lint                # Lint
pnpm clean               # Clean artifacts

# ================ Migrations ================
pnpm --filter @airtone/api run migration:generate -- src/database/migrations/<Name>
pnpm --filter @airtone/api run migration:run
pnpm --filter @airtone/api run migration:revert

# ================ Self-test ================
pnpm selftest            # Wait for API then run 14 checks
pnpm selftest-once       # Run immediately
pnpm diagnose-models --warmup

# ================ Desktop packaging / release ================
pnpm desktop:pack:mac -- --arm64   # macOS Apple Silicon installer
pnpm desktop:pack:win              # Windows installer
gh release upload v0.3.0 release/AirTone-Studio-*-macOS-AppleSilicon-arm64.zip
```

---

## Architecture Constraints & Lessons

| Constraint / lesson | Notes |
|------|------|
| **Single-user mode** | No login; optional `SimpleApiKeyGuard` via `X-API-KEY` |
| **Zero-cost DTO sharing** | Types derive from `@airtone/shared` Zod schemas |
| **Deterministic DSP** | Same input + params must yield the same MD5 (selftest anchor) |
| **BullMQ memory mode** | Desktop runs processors in-process via memory-runner; patches maintained by `postinstall` |
| **Pinned queue deps** | `bullmq` / `ioredis-mock` versions are locked; check `patch-deps.cjs` anchors before upgrading |
| **TypeORM scans .js only** | Production loads `.js` migrations only to avoid stray `.ts` SyntaxErrors |
| **SQLite WASM** | `sql.js` initializes WASM in `main.ts` to avoid native ABI conflicts |
| **Render-time defense** | Page-level Zod parsing uses `safeParse` + fallback; top-level `RouteErrorBoundary` |
| **Single version source** | Version resolved by API `app-version.ts`; never hardcoded in UI |
| **Distribution proxy** | All upstream calls proxied server-side; local data persisted with ID mappings first |
| **Public repo hygiene** | `.env`, models, build artifacts and internal notes are gitignored |

---

## Packaging & Distribution

The desktop build uses `@yao-pkg/pkg` to bundle the NestJS backend, Vite output, Node runtime, IR assets and models into a single binary:

- **macOS**: `.app` + zip, ad-hoc signed (replaceable with Developer ID + notarization)
- **Windows**: `.exe` + zip, optional SHA-256 signing
- On launch it serves `127.0.0.1:4000` and opens the default browser

Artifact names include architecture and date, e.g. `AirTone-Studio-20261207-macOS-AppleSilicon-arm64.zip`.

Update check: the desktop client calls `/api/app/update-check` and reads the official manifest `https://airtone.melosian.com/version.json`. To use GitHub Releases instead, set `AIRTONE_UPDATE_GITHUB_REPO=iMerl/airtone-studio` when packaging.

---

## Documentation

| Document | Path |
|------|------|
| Product requirements v2.0 | [docs/AirTone-Studio-PRD-v2.0.md](docs/AirTone-Studio-PRD-v2.0.md) |
| Technical architecture v2.0 | [docs/AirTone-Studio-Tech-Arch-v2.0.md](docs/AirTone-Studio-Tech-Arch-v2.0.md) |
| Distribution PRD | [docs/AirTone-Studio-Distribution-PRD-v1.0.md](docs/AirTone-Studio-Distribution-PRD-v1.0.md) |
| Distribution tech design | [docs/AirTone-Studio-Distribution-Tech-Design-v1.0.md](docs/AirTone-Studio-Distribution-Tech-Design-v1.0.md) |
| Desktop packaging handbook | [docs/AirTone-Studio-Desktop-Packaging-Handbook-v1.0.md](docs/AirTone-Studio-Desktop-Packaging-Handbook-v1.0.md) |
| License & activation spec | [docs/AirTone-Studio-License-Auth-Spec-v1.0.md](docs/AirTone-Studio-License-Auth-Spec-v1.0.md) |
| Mastering presets | [docs/AirTone-Studio-Mastering-Presets.md](docs/AirTone-Studio-Mastering-Presets.md) |

---

## Copyright

AirTone Studio is part of **Melosian Creation**, covering music creation, optimization, copyright registration, global DSP distribution, YouTube asset management and revenue reporting.

- Software copyright (DSP / UI / presets): Melosian Creation
- Distributor: IMERL NETWORK LIMITED
- License: EULA v1.0.0 (local, non-exclusive, non-transferable, no redistribution or SaaS)
- Third-party assets: CC0 cabinet IR samples; HT-Demucs ONNX model copyright Meta

© AirTone Studio · Melosian Creation · IMERL NETWORK LIMITED
