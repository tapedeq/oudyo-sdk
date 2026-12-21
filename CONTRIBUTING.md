# Contributing to the Oudyo SDK

Thanks for your interest in improving `@oudyo/sdk`! Bug reports, fixes and well-scoped
features are welcome. All changes are reviewed and merged by the maintainer.

## Setup

You need [Node.js](https://nodejs.org/) 24 or newer (CI runs on 24 and 26; `.nvmrc` pins 26) and
[pnpm](https://pnpm.io/).

```bash
pnpm install
```

No API key and no network access are needed to work on the SDK: the tests stub `fetch` and
never talk to the Oudyo API. See [Reporting bugs](#reporting-bugs) for the closed API beta.

## The check loop

Run these before opening a PR, in this order:

```bash
pnpm run typecheck   # tsc --noEmit
pnpm run check       # oxfmt --check && oxlint (use `pnpm run format` to fix formatting)
pnpm run test:ci     # vitest, single run (`pnpm test` for watch mode)
pnpm run build       # tsdown
```

CI runs the same steps on Node 24 and Node 26.

## Tests

- Tests use [Vitest](https://vitest.dev/) and mirror `src/` under `tests/`
  (e.g. `src/search/` is covered by `tests/search/`).
- Client tests stub `fetch` with `vi.stubGlobal`. Search tests use factories in
  `tests/search/factories.ts`.
- Please add or update tests with every behavior change.

## Pull requests

1. Fork the repo and open a PR against `main` from your fork.
2. Keep PRs focused: one logical change per PR.
3. Make sure the [check loop](#the-check-loop) passes.

PRs are **squash-merged**, and the **PR title becomes the commit message** on `main`. Releases are
automated with [semantic-release](https://github.com/semantic-release/semantic-release) based on
that message, so the title must follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<optional scope>): <subject, starting lowercase>
```

| Type                                                                  | Effect on release |
| --------------------------------------------------------------------- | ----------------- |
| `feat`                                                                | minor release     |
| `fix`, `perf`, `revert`                                               | patch release     |
| any type followed by `!`, e.g. `feat!: drop the old client`           | major release     |
| `docs`, `chore`, `refactor`, `test`, `style`, `build`, `ci`, `agents` | no release        |

**Breaking changes:** either mark the PR title with `!` (e.g. `fix(client)!: rename the apiKey
option`), or put a `BREAKING CHANGE: <what breaks and how to migrate>` paragraph in the PR
description. The maintainer merges every PR and copies such a paragraph into the squash commit
message as a footer.

`agents` is for changes to how coding agents behave in this repo (e.g. `AGENTS.md` or agent
configuration). A CI check validates the PR title; the exact list of allowed types lives in
`.github/workflows/pr-title.yml` and `commitlint.config.js`.

You don't need to follow a commit format for the individual commits in your PR (they are
squashed away), only for the title. If you use the repo's local git hooks (installed by
`pnpm install`), commit messages are linted by `commitlint`.

**Do not bump versions or run release commands.** The `version` in `package.json` stays at
`0.0.1` in git, and releases are cut automatically when PRs are merged to `main`.

## Specs

This repo uses [OpenSpec](https://github.com/Fission-AI/OpenSpec) to keep a written description
of the SDK's behavior in `openspec/specs/`. Whether your PR needs a spec depends on its type:

| PR type                                          | Spec                     |
| ------------------------------------------------ | ------------------------ |
| `feat`, breaking changes, new public API         | Expected                 |
| `fix` that changes documented behavior           | Update the affected spec |
| `docs`, `chore`, `test`, `refactor`, other `fix` | Not needed               |

This is a guideline, not a hard CI gate. If you're unsure, or don't want to write the spec
yourself, describe the intended behavior in the PR description and we'll help write the spec
before merging.

How to add one:

- The OpenSpec CLI is **optional**. The format is plain markdown, so you can write the files by
  hand. Look at `openspec/changes/archive/` for finished examples.
- Add a folder `openspec/changes/<id>/` containing a short `proposal.md` and the requirement
  changes under `specs/<capability>/spec.md` (using `## ADDED Requirements`,
  `## MODIFIED Requirements`, etc.).
- **Only add the `openspec/changes/<id>/` folder.** Don't edit `openspec/specs/` directly or
  archive the change yourself; the maintainer archives it into `openspec/specs/` at merge or
  release time.
- Naming: change IDs and capability names use `{scope}-{module}[-{feature}]`, all kebab-case
  (hyphens only, no underscores). `scope` is one of `client`, `analysis`, `index` or `general`;
  `module` is the subsystem (see `openspec/config.yaml`). Prefer extending an existing
  capability over creating a new one. Change IDs are verb-led, e.g. `add-initial-key-detection`.

## Reporting bugs

Please [open an issue](https://github.com/tapedeq/oudyo-sdk/issues/new/choose) using the bug
report template and include the SDK version, your Node.js version, and a minimal reproduction.
**Never include your API key.**

The Oudyo API is currently in closed beta. If you don't have API access you can still
contribute: the whole test suite runs offline, so you can reproduce and fix most SDK issues
without it. For API access or account questions, see [oudyo.com](https://www.oudyo.com/).

## Project layout

See [AGENTS.md](AGENTS.md) for an overview of the code layout and conventions (it is written for
coding agents, but is a good human-readable map too).
