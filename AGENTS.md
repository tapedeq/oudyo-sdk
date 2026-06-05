# Agent Instructions for oudyo-sdk

## Project Overview

TypeScript SDK for Oudyo's audio understanding API. Publishes as ESM-only package with dual exports: root (`./`) and `/client`.

## Setup & Commands

```bash
pnpm install          # Install dependencies
pnpm run build        # Build with tsdown
pnpm run dev          # Build in watch mode
pnpm run test         # Run vitest in watch mode
pnpm run typecheck    # Type check without emitting
```

**Command order for verification:** typecheck → test → build

## Build System

- **tsdown** (not tsc) is the build tool. Config: `tsdown.config.ts`
- Two entry points defined:
  - `src/index.ts` → `dist/index.mjs`
  - `src/client/index.ts` → `dist/client/index.mjs`
- Type declarations generated via `dts.tsgo: true` (TypeScript native preview)
- `dist/` directory is the only published artifact

## TypeScript Configuration

- Uses **TypeScript 6.0 preview** (`@typescript/native-preview`)
- Module system: `module: "preserve"`, `moduleResolution: "bundler"`
- Strict mode enabled with `noUnusedLocals`
- Target: `esnext`, includes DOM libs for `fetch`, `FormData`, `Blob`, `crypto.subtle`

## Project Structure

```
src/
  index.ts           # Re-exports from client
  client/
    index.ts         # Main SDK: OudyoClient class + types
tests/
  index.test.ts      # Vitest unit tests
```

## SDK Architecture

**`src/client/index.ts`** contains the entire SDK:
- `OudyoClient` class: HTTP client for Oudyo API
- Key methods: `indexAudio()`, `searchByAudio()`, `searchByText()`, `getJobResult()`, `waitForJob()`
- Uses native `fetch`, `FormData`, `Blob` (DOM APIs)
- Custom error class: `OudyoApiError` with status code
- Polling pattern in `waitForJob()` with configurable timeout/interval

## Testing

- Vitest configured implicitly (no config file)
- Run tests: `pnpm test` (watch mode) or `pnpm test -- --run` (CI mode)
- Single test file: `tests/index.test.ts`

## OpenSpec Workflow

This repo uses OpenSpec (`openspec/` dir) with spec-driven workflow:
- Config: `openspec/config.yaml`
- OpenCode skills available: `openspec-propose`, `openspec-apply-change`, `openspec-explore`, `openspec-archive-change`

## Package Publishing

- `prepublishOnly` hook runs build automatically
- Only `dist/` is published (see `files` field)
- Uses `bumpp` for version management

## Constraints & Gotchas

- **ESM-only**: No CommonJS support. `type: "module"` in package.json
- **DOM APIs required**: SDK uses `fetch`, `FormData`, `Blob`, `crypto.subtle` - ensure DOM types available
- **Dual exports**: When adding features, consider if they belong in root or `/client` export
- **tsdown not tsc**: Don't use `tsc` for builds; it only type-checks
- **No linter/formatter config**: No ESLint or Prettier configured

## Planned modules

Two additional modules planned:
- `analysis` for simple audio analysis (key and tempo)
- `index` for managing a (set of) vector indexes to enable search based on the embeddings.
