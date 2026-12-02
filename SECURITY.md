# Security Policy

Relay runs generated servers and browsers on your machine, and it handles API
credentials. We take that seriously.

## Reporting a vulnerability

**Do not open a public issue for a security problem.**

Use GitHub's private vulnerability reporting on
<https://github.com/obaid1dev/Relay/security/advisories/new>, or email the
maintainer listed on the repository profile. Include:

- a description of the issue and its impact,
- steps to reproduce,
- the version or commit you tested,
- any suggested fix.

You can expect an acknowledgement within a few days. Please give us time to
release a fix before disclosing publicly.

## Supported versions

Relay is pre-1.0. Security fixes land on `main`; please test against the latest
commit before reporting.

## Security model

### Local-first by design

There is no Relay server or account. The backend listens on demand, the database
and generated projects stay in `RELAY_HOME`, and no telemetry is sent anywhere.

### SSRF protection

Remote specification URLs are validated before fetching and again on every
redirect:

- only `http` and `https` are allowed,
- URLs with embedded credentials are rejected,
- loopback, private, link-local, CGNAT, multicast, and cloud-metadata hostnames
  and addresses are blocked,
- hostnames are resolved and checked, not just string-matched,
- responses are capped at 6 MB, fetches at 15 seconds, with a bounded redirect
  chain.

Local-network specifications are opt-in through Settings and are intended for
development APIs you control.

### Secret storage

- Credentials are encrypted with AES-256-GCM using a 32-byte key stored at
  `RELAY_HOME/secret.key` with owner-only permissions where the platform allows it.
- Secrets are decrypted only to construct the environment of a generated server
  process.
- The API exposes only a mask and an update timestamp, never the stored value.
- Secret values are never written into generated source, `.relay.json`, READMEs,
  logs, activity entries, or the UI.

### Generated project confinement

- Project folders are derived from a sanitized slug plus a short id.
- Every generated file path is resolved and checked against the project root
  before writing.
- Generated projects contain no credentials; authentication is supplied at
  runtime through environment variables.

### Process and browser isolation

- Each generated server runs as a separate child process with a bounded lifetime
  and captured output.
- Browser sessions use dedicated profile folders under `RELAY_HOME`. Relay opens
  the installed Google Chrome through Playwright's official `channel: "chrome"`
  by default, or Playwright Chromium if selected in Settings.
- Relay never opens, reads, copies, or modifies the user's personal Chrome
  profile. Cookies and signed-in state stay inside the dedicated Relay profile.
- Relay does not use stealth plugins or fingerprint spoofing, and does not
  disable browser security. If a site rejects an automated browser, Relay
  reports the failure and offers a manual sign-in/recording workflow instead of
  bypassing the check.
- Browser actions only run the steps you reviewed, with timeouts.

### Destructive actions

- `DELETE` operations and operations whose names or descriptions imply
  destructive behavior are flagged.
- Destructive tools must be explicitly acknowledged before they can be generated.
- Removing projects or browser sessions requires confirmation in the UI.

## Hardening checklist for users

- Keep `RELAY_HOME` on a disk only you can read.
- Review generated tools before connecting a server to an MCP client.
- Prefer scoped API tokens.
- Leave "allow local network specs" off unless you need it.
- Delete projects you no longer use; their secrets are removed with them.

## Out of scope

- Vulnerabilities in third-party services you connect Relay to.
- Attacks that require an already-compromised local account or filesystem access.
- Denial of service from intentionally huge documents beyond the enforced limits.
