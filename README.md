# Relay

**Anything into MCP.** Relay turns a website or an API into a real, standalone
[Model Context Protocol](https://modelcontextprotocol.io) server that runs on your
machine over stdio.

You describe the source in the app, pick or edit the tools, and Relay writes a
complete TypeScript project, installs its dependencies, compiles it, and lets you
test the tools from the UI. There is no hosted service, no account, and no AI API
key: analysis is deterministic and everything runs locally.

---

## What it does

| Source                      | What Relay does                                                                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **OpenAPI file**            | Parses OpenAPI 3.0 / 3.1 JSON or YAML, resolves local `$ref`s, and turns every operation into an HTTP MCP tool.                                      |
| **API documentation URL**   | Fetches the URL. If it is an OpenAPI document, it imports it. If it is HTML, Relay says so and lets you define endpoints by hand.                    |
| **Website**                 | Opens the site in a real Chromium profile you control, inspects visible inputs and buttons, and records clicks to build a Playwright-backed tool.    |

Every generated project is a normal npm project using the official
`@modelcontextprotocol/sdk` with a `StdioServerTransport`. You can open it, read
it, build it, and connect it to any MCP client.

### The app

- **Overview** — projects, sessions, tests, and activity at a glance.
- **My MCPs** — search, filter, start/stop, inspect tools, logs, and connection config.
- **Create MCP** — a four-step wizard: choose a source, connect, select or edit tools, review and generate.
- **Browser Sessions** — managed Chromium profiles, navigation, page inspection, and interaction recording.
- **Activity** — an audit-style feed of analyses, generations, tests, and runtime events.
- **Settings** — theme, generation defaults, browser visibility, network policy, storage, and reset.
- **Docs** — built-in reference for generated servers and client configuration.

Dark is the default theme; a complete light theme is included.

---

## Requirements

- **Node.js 23.4 or newer** (Relay uses the built-in `node:sqlite` module; tested on Node 24).
- Windows 10/11, macOS, or Linux.
- For website sources: Chromium, installed once with `npm run playwright:install`.

---

## Quick start

```bash
git clone https://github.com/obaid1dev/Relay.git
cd Relay
npm install
npm run playwright:install   # only needed for website sources
npm run dev
```

Then open <http://localhost:4317>.

`npm run dev` starts both processes:

- Web UI (Vite) on **4317**, proxying `/api` to the backend.
- API on **4318**.

### Production mode

```bash
npm run build     # builds the web app into apps/desktop-web/dist
npm start         # backend serves the API and the built UI on 4318
```

Open <http://localhost:4318>.

---

## Try it without an external service

Relay ships with a local demo API and a sample OpenAPI document.

1. Start the app with `npm run dev`.
2. Open **Create MCP**, choose **OpenAPI**, and use the **Load demo API** action.
3. Keep the generated tools, then generate the server.
4. When the build finishes, open the project and run a tool from the **Test** tab —
   for example `list_products` with `{ "limit": 3 }`.
5. Copy the **Connect** snippet into your MCP client.

The sample API lives at `/api/demo-api` and supports listing, creating, reading,
and archiving products, plus feedback. It is served by the same backend, so the
whole loop works offline.

---

## How generation works

For every project Relay writes a self-contained folder:

```
~/.relay/projects/<slug>-<short-id>/
├── package.json
├── tsconfig.json
├── README.md
├── .env.example
├── .relay.json          # source metadata (never secrets)
└── src/
    ├── index.ts         # MCP server registration (stdio)
    ├── schema.ts        # input schema helpers
    ├── tools.ts         # generated API tool definitions   (API projects)
    ├── http.ts          # HTTP execution engine            (API projects)
    ├── actions.ts       # generated browser actions        (website projects)
    └── browser.ts       # Playwright execution engine      (website projects)
```

- **API tools** carry a method, path, parameters, and body mapping. The runtime
  engine builds the URL, applies auth, sends the request, and returns the status,
  headers, and body as MCP content.
- **Browser actions** carry a start URL and an ordered list of steps (`goto`,
  `click`, `fill`, `press`, `select`, `waitForText`, `assertText`, `wait`) using
  resilient locators (role, label, placeholder, text, test id, CSS).
- Destructive operations (write methods, or actions you mark) must be explicitly
  acknowledged before they can be included.
- The compiled entry point is `dist/index.js`.

### Runtime configuration

Secrets are injected as environment variables when Relay starts or tests a
server. They are never written into generated source.

| Variable               | Purpose                                                        |
| ---------------------- | -------------------------------------------------------------- |
| `RELAY_BASE_URL`       | Overrides the API base URL.                                    |
| `RELAY_AUTH_TYPE`      | `bearer`, `apiKey`, `basic`, or `custom`.                      |
| `RELAY_AUTH_VALUE`     | The credential itself (token, key, or `user:password`).        |
| `RELAY_AUTH_HEADER`    | Header name for `apiKey` (for example `X-API-Key`).            |
| `RELAY_HEADERS_JSON`   | JSON object of extra headers for `custom` auth.                |
| `RELAY_TIMEOUT_MS`     | Per-request timeout.                                           |
| `RELAY_BROWSER_PROFILE`| Chromium profile folder used by website servers.               |
| `RELAY_BROWSER_HEADLESS`| Set to `false` to watch browser actions.                      |

---

## Repository layout

```
apps/
  backend/            Express API, SQLite, jobs, runtime control
  desktop-web/        React + Vite + Tailwind UI
packages/
  shared/             Shared types and naming helpers
  api-analyzer/       SSRF-safe fetch, OpenAPI parsing, tool planning
  mcp-generator/      Project writer and server templates
  mcp-runtime/        Process lifecycle, build, logs, MCP test client
  website-analyzer/   Managed Chromium sessions, inspection, recording
tests/
  unit/               Vitest unit tests
  fixtures/site/      Local test website for browser flows
```

---

## Local data

By default Relay stores everything under `~/.relay` (`%USERPROFILE%\.relay` on
Windows). Set `RELAY_HOME` to move it.

```
~/.relay/
├── relay.db          # projects, sessions, settings, activity, logs
├── secret.key        # 32-byte AES key, created with owner-only permissions
├── projects/         # generated MCP servers
└── profiles/         # Chromium profiles for browser sessions
```

See [`.env.example`](.env.example) for the supported environment variables.

---

## Security model

- **SSRF protection** — remote specification URLs are resolved and checked before
  every fetch, including every redirect. Loopback, private, link-local, CGNAT,
  multicast, and cloud-metadata addresses are blocked unless you explicitly allow
  local network specs in Settings.
- **Path confinement** — project files are written with `path.resolve` checks so a
  crafted name cannot escape the project directory.
- **Encrypted secrets** — credentials are stored with AES-256-GCM. The key lives
  in `secret.key` with restricted permissions. Secrets are decrypted only to build
  a process environment.
- **Secret masking** — API responses expose only a masked hint and a timestamp,
  never the stored value. Logs and activity entries are scrubbed of credentials.
- **Confirmation for destructive work** — destructive HTTP operations and browser
  actions require an explicit acknowledgement; deletion of projects and sessions
  requires a typed confirmation.
- **Timeouts and limits** — remote documents are capped at 6 MB, fetches at 15 s
  with a bounded redirect chain, tool calls have configurable timeouts, and job
  progress is bounded.
- **No credential logging** — request headers and secret values are never written
  to server logs.

See [SECURITY.md](SECURITY.md) for the full policy and how to report a problem.

---

## Testing

```bash
npm test               # unit tests (Vitest)
npm run typecheck      # TypeScript across every workspace
npm run build          # production UI build
```

Unit tests cover URL/SSRF validation, OpenAPI parsing and tool planning, project
generation (including secret-free output), job state transitions, and secret
encryption.

End-to-end scripts drive the running backend against real generated servers:

```bash
npm run test:e2e:api                   # generate, build, test, start, stop an API server
npm run test:e2e:site                  # local fixture site, in its own terminal
npm run test:e2e:website               # inspect, generate, build, and run a browser tool
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for details.

---

## Troubleshooting

- **`Cannot find module 'node:sqlite'`** — upgrade to Node 23.4 or newer.
- **Website tools cannot find Chromium** — run `npm run playwright:install`.
- **`RELAY_BROWSER_PROFILE is not set`** — attach the tool to a browser session in
  the project's Connect tab, or set the variable yourself.
- **A locator stopped matching** — the site changed. Re-record the action in
  Browser Sessions and regenerate the project.
- **A generated build failed** — open the project folder and run `npm run build`
  to see the full compiler output.
- **Port already in use** — set `RELAY_PORT` (API) or `RELAY_WEB_PORT` (Vite).

---

## License

MIT — see [LICENSE](LICENSE).
