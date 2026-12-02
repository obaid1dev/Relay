# Contributing to Relay

Thanks for taking the time to improve Relay. This guide covers the dev loop, the
project layout, and the checks a change should pass.

## Getting set up

Requirements: Node.js 23.4+ (Node 24 recommended) and npm.

```bash
git clone https://github.com/obaid1dev/Relay.git
cd Relay
npm install
npm run playwright:install   # required for website sources and browser tests
npm run dev                  # API on 4318, UI on 4317
```

The first run creates `~/.relay` (or `RELAY_HOME`) with the SQLite database,
key file, projects, and browser profiles. Nothing leaves your machine.

## Repository layout

```
apps/
  backend/          Express API, SQLite repositories, job runner, runtime control
  desktop-web/      React 19 + Vite + Tailwind UI
packages/
  shared/           Cross-workspace types and naming helpers
  api-analyzer/     SSRF-safe fetching, OpenAPI parsing, tool planning
  mcp-generator/    Project writer and the generated-server templates
  mcp-runtime/      Process lifecycle, build/install, MCP stdio test client
  website-analyzer/ Chrome detection, sessions, tabs, page inspection, recording
tests/
  unit/             Vitest suites
  e2e/              Scripts that drive the running backend end to end
  fixtures/site/    Local test website
```

Workspace packages point directly at their TypeScript sources, so there is no
build step between packages during development.

## Checks

Run these before opening a pull request:

```bash
npm run typecheck   # every workspace
npm test            # Vitest unit suites
npm run build       # production web build
```

The unit suites cover URL and SSRF validation, OpenAPI parsing and tool planning,
project generation (including verifying that secrets never reach disk), job state
transitions, and secret encryption.

## End-to-end verification

These scripts use real generated servers and a real browser. Start the backend
first:

```bash
npm run dev:api
```

### API flow

```bash
npm run test:e2e:api
```

This imports the bundled sample OpenAPI document, generates a project, installs
and compiles it, calls `list_products` against the local demo API, starts and
stops the managed server, and prints the client configuration.

### Website flow

```bash
npm run playwright:install
npm run test:e2e:site                       # in its own terminal
npm run test:e2e:website
```

This opens a managed session, inspects the fixture site, builds a browser tool
from a discovered element, generates and compiles it, closes the session, then
runs the tool so the generated server launches its own Chrome window.

Generated projects are written under `$RELAY_HOME/projects`; their build output
is real, so a failure here is a real failure.

## Making changes

- **Types** live in `packages/shared`. Keep the API surface small and explicit.
- **Backend routes** validate input with Zod and return errors through
  `AppError`/`errorMiddleware`. Do not leak stack traces or secrets.
- **Generated code** is produced from templates in
  `packages/mcp-generator/templates`. If you change the runtime engine, the
  templates and any tests that assert on generated output must change together.
- **UI** uses the design tokens in `apps/desktop-web/src/index.css` and the
  primitives in `src/components/ui`. Prefer those primitives over new one-off
  styles, keep both themes working, and use Lucide icons.
- **Secrets** must never be written to generated source, API responses, logs,
  activity entries, or the UI. Use the encryption helper and return masked values.
- **Paths** must stay inside their intended directory. Use the existing
  `inside()`/`path.resolve` guards for anything derived from user input.

## Code style

- TypeScript, strict mode, ESM. Imports already use `.js` extensions in backend
  code to match the NodeNext resolution used by generated projects.
- Prefer small, named functions and explicit error messages that tell the user
  what to do next.
- Comments should explain why something is done, not restate the code.

## Submitting

1. Create a branch: `git checkout -b feature/short-description`.
2. Make focused commits with a clear message.
3. Run the checks above.
4. Open a pull request describing the change and how you verified it.

For security issues, do not open a public issue — follow [SECURITY.md](SECURITY.md).

## License

By contributing you agree that your changes are licensed under the MIT License.
