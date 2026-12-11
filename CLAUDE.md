# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

GitHub Desktop: an Electron + TypeScript + React app (Git GUI). Yarn 1 (not npm), Node per `.nvmrc`. Two `package.json`s: root (dev tooling, scripts) and `app/` (runtime deps); `yarn` at the root installs both via `postinstall`.

## Commands

```bash
yarn                    # install (also runs script/post-install.ts)
yarn build:dev          # webpack compile + build into out/ (required before first start, and after main-process changes)
yarn start              # launch dev app; renderer changes are recompiled on the fly
yarn lint               # prettier --check + eslint (custom rules in eslint-rules/)
yarn lint:fix
yarn test               # unit (--runInBand) + script tests
yarn test:unit          # Jest, run under Electron's node (ELECTRON_RUN_AS_NODE=1), config in app/jest.unit.config.js
yarn test:script        # tests for script/
yarn cli <args>         # run the CLI (app/src/cli) via ts-node
```

Run one test file or test name (note the Electron-run Jest, so use the yarn script, not bare `jest`):

```bash
yarn test:unit app/test/unit/path/to/foo-test.ts
yarn test:unit -t "name pattern"
```

Unit tests live in `app/test/unit/**/*-test.ts(x)`, mirroring `app/src/` layout; git fixtures in `app/test/fixtures`, helpers in `app/test/helpers`, Electron mocks in `app/test/__mocks__`.

## Architecture

Standard Electron split, under `app/src/`:

- `main-process/` – Electron main process: window management (`app-window.ts`), menus, IPC handlers (`ipc-main.ts`), crash/exception reporting, Squirrel updater. Changes here need `yarn build:dev` + restart.
- `ui/` – React renderer. `ui/index.tsx` bootstraps; `ui/app.tsx` is the root.
- `lib/` – renderer-side logic: git wrappers (`lib/git/*`, one module per git command, built on `core.ts`/`spawn.ts`), GitHub API (`api.ts`), stores, parsers, editors/shells integration, `trampoline/` (local server used so git's askpass/credential-helper calls route back into the app), `ssh/`, `notifications/`, `stats/`.
- `models/` – plain data types shared everywhere.
- `cli/` – the `github` command-line launcher. `crash/` – crash-window renderer. `highlighter/` – syntax highlighting worker.
- IPC channel types are declared in `lib/ipc-shared.ts`; use the typed wrappers in `lib/ipc-renderer.ts` / `main-process/ipc-main.ts` / `ui/main-process-proxy.ts` rather than raw `ipcRenderer`.

### State flow (the key thing to understand)

One-way flow: **UI component → `Dispatcher` (`ui/dispatcher/dispatcher.ts`) → `AppStore` (`lib/stores/app-store.ts`) → `emitUpdate()` → `App` re-renders from `IAppState`**.

- `AppStore` is the single large store; it composes smaller stores in `lib/stores/` (`GitStore` per repository via `git-store-cache.ts`, `AccountsStore`, `RepositoriesStore`, `PullRequestStore`, etc.). Per-repository UI state lives in `repository-state-cache.ts`.
- `AppStore` methods that mutate state are prefixed with `_` and commented "shouldn't be called directly. See `Dispatcher`" — call them via `Dispatcher` only (see `docs/contributing/styleguide.md`).
- Put non-trivial state-update rules in standalone, unit-testable functions instead of inline in `AppStore` (`docs/technical/adding-tests.md`).
- Git operations shell out to the bundled/system `git` (`vendor/`, `lib/git/`); tests use real temporary repos from fixtures rather than mocks.

### Feature flags

`lib/feature-flag.ts`: preview features are on in dev builds (`__DEV__`) or with `GITHUB_DESKTOP_PREVIEW_FEATURES=1`; beta features also on the beta release channel. Gate unfinished UI there (see `docs/technical/feature-flagging.md`).

### Build

`app/webpack.common.ts` / `webpack.development.ts` / `webpack.production.ts` produce separate bundles for main, renderer, crash, cli, highlighter. `script/` holds TypeScript build, package, and release tooling (own `tsconfig.json`; typecheck with `yarn compile:script`). `changelog.json` is validated by `yarn validate-changelog` and linted by eslint.

## Conventions

- Style is enforced by prettier + `.eslintrc.yml` + project rules in `eslint-rules/` (test those with `yarn test:eslint`); run `yarn lint:fix` rather than hand-formatting.
- JSDoc comments use exactly `/** */`.
- A test-only OAuth app is bundled (`app/app-info.ts`) so GitHub.com sign-in works locally; it does not work with GitHub Enterprise. Override with `DESKTOP_OAUTH_CLIENT_ID` / `DESKTOP_OAUTH_CLIENT_SECRET` at build time (`docs/technical/oauth.md`).
- `docs/technical/` and `docs/contributing/` have deeper notes (dialogs, error reporting, editor integration, Linux/macOS/Windows setup). Official Linux support does not exist upstream; Linux builds come from the community fork.
