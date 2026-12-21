# Agent Instructions for oudyo-sdk

## Project Overview

TypeScript SDK for Oudyo's audio understanding API. ESM-only, publishes `dist/` with three
entry points/exports: root (`.`), `/client`, `/search`.

- **`src/client`** — `OudyoClient`: thin HTTP client for the Oudyo API (indexing jobs, search
  embeddings, usage limits). No local state.
- **`src/search`** — `OudyoSearchClient`: local hybrid search built _on top of_ a client.
  Combines a vector index and a lyrics/phoneme token (BM25-ish) index via RRF fusion, keyed by
  "space id" (embedding mode + version). Persists via a `PersistenceAdapter`
  (`NodeFsPersistence` provided).
- There is **no `indexing` module** — it existed historically (see git history /
  `openspec/changes/archive/2026-06-08-migrate-to-typescript-hnsw`) but was folded into
  `src/search`. Don't recreate an `/indexing` export; put local-index/search code under
  `src/search`. A third module may be added later (openspec config already allows an
  `analysis` scope), but none exists yet.

## Setup & Commands

```bash
pnpm install          # Install dependencies
pnpm run build        # Build with tsdown
pnpm run dev          # Build in watch mode
pnpm run test         # vitest in watch mode (pnpm test -- --run for CI mode)
pnpm run typecheck    # tsc --noEmit (tsc only checks here; it never builds)
pnpm run lint         # oxlint (type-aware)
pnpm run format       # oxfmt (writes)
pnpm run check        # oxfmt --check && oxlint — run this before calling work done
```

Verification order: `typecheck` → `lint`/`format` → `test` → `build`.

## Build System

- **tsdown** (not `tsc`) builds the package. Entry points are declared explicitly in
  `tsdown.config.ts` — adding a new export means adding it there _and_ in `package.json#exports`.
  Current entries: `src/index.ts`, `src/client/index.ts`, `src/search/index.ts`.
- Type declarations are generated via `dts.tsgo: true` (TypeScript 6 native-preview compiler).
- Only `dist/` is published (`files` field); `prepublishOnly` runs the build automatically.

## Conventions

- Each module exposes a curated `index.ts` barrel (see `src/search/index.ts`) — export types
  with `export type`, re-export concrete classes separately. `verbatimModuleSyntax` is on, so
  mixing these up is a type error, not a lint warning.
- `src/search` depends on `src/client` (imports `OudyoClient`/types from `../client`), not the
  other way around.
- API responses use `snake_case` wire fields (e.g. `phoneme_ngrams`, `next_reset`); the client
  maps these to camelCase `Raw*` → public types internally (see `mapTokenChunk` etc. in
  `src/client/index.ts`). Keep that mapping pattern for any new endpoint.
- Commit messages are linted (`commitlint`, conventional commits) via a `commit-msg` husky hook.
  The allowed `type-enum` is extended with an `agents` type for changes to agent behavior in this
  repo (e.g. `AGENTS.md`, agent config).
- Pull requests are squash-merged and the PR title becomes the commit message, so titles must be
  conventional commits too; `.github/workflows/pr-title.yml` enforces this (keep its type list in
  sync with `commitlint.config.js`). See `CONTRIBUTING.md`.
- Supported Node: `engines.node` is `>=24`; CI runs the checks on Node 24 and 26, and `.nvmrc`
  pins 26 for development.

## Testing

- Vitest, no config file. Tests mirror `src/` under `tests/` (`tests/search/` for
  `src/search/`). `tests/search/factories.ts` uses `fishery`/`@faker-js/faker` for fixtures.
- No network/services required; `fetch` is stubbed with `vi.stubGlobal` in client tests.

## Releases

Releases are automated with `semantic-release` on pushes to `main` (`.github/workflows/release.yml`,
`.releaserc.json`). Commit types drive the version bump: breaking changes -> major, `feat` -> minor,
`fix`/`perf` -> patch. Breaking changes are marked with `type!:` or a `BREAKING CHANGE:` footer (`.releaserc.json`
sets `parserOpts` on the commit analyzer and notes generator to understand `!`). Other types (`docs`, `chore`,
`refactor`, `test`, `style`, `agents`, ...) do not trigger a release. semantic-release publishes `@oudyo/sdk` to npm using the `NPM_TOKEN`
secret, creates a GitHub release, and attaches the packed tarball (`release/*.tgz`). Nothing is
committed back to `main`; the `version` in `package.json` stays at `0.0.1` in git and is stamped in
CI only. Do not bump versions or run release commands locally—merge conventional commits to `main`.

## OpenSpec Workflow

Spec-driven workflow in `openspec/` (`openspec/config.yaml`). Change/capability IDs are
`{scope}-{module}[-{feature}]`, kebab-case only; `scope` is `client`, `analysis`, `index`, or
`general`. The OpenSpec tooling is optional: the format is plain markdown, so changes can be
written by hand under `openspec/changes/<id>/`. See `CONTRIBUTING.md` for when a spec is expected
(`feat`, breaking changes, new public API) and for the contributor workflow. Contributors only
add `openspec/changes/<id>/`; the maintainer archives it into `openspec/specs/`.
