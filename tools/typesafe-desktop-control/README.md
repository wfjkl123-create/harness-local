# TypeSafe Desktop Control

A local macOS MCP server that turns a conversation into a bounded desktop action:

1. Observe the current desktop state.
2. Ask TypeSafe to select one action and one supplied target.
3. Apply deterministic policy in code.
4. Execute through fixed macOS commands without a shell.
5. Re-observe the desktop and report whether the requested result was verified.

## Current safe surface

- Observe the frontmost application/window.
- List open windows and focus one exact observed window.
- Launch or focus an installed application.
- Open an explicit HTTP(S) URL.
- Open a safe existing document, media file, or directory.
- Reveal a safe existing path in Finder.

Requests that need rendered-screen understanding, clicking, dragging, or filling a
non-sensitive field are returned as `delegate_visual`. The conversational agent can
then use its visual computer controller and verify the result. High-risk requests are
returned as `blocked_high_risk` and cannot be executed by this server.

The server does **not** send messages, publish, delete, pay, install software, change
permissions/settings, enter credentials, run arbitrary shell commands, or interpret
a click/toast/queue as proof of completion.

## Run

The server first reads `TYPESAFE_API_KEY` from the process or workspace `.env`, then
falls back to the macOS Keychain service `ai.typesafe.desktop-control`. It never prints
the credential.

The TypeSafe request contains the user's command, the frontmost application name, and
only a locally shortlisted set of candidate app/window names or explicit URLs/paths.
It does not send screenshots, rendered page content, clipboard contents, or credentials.

```bash
node tools/typesafe-desktop-control/src/cli.js doctor
node tools/typesafe-desktop-control/src/cli.js command '打开飞书'
node tools/typesafe-desktop-control/src/cli.js command --execute '打开飞书'
node tools/typesafe-desktop-control/src/mcp-server.js
```

To store the key without placing it in a project file or shell history, run this in a
terminal and enter the key at the hidden `password data` prompt:

```bash
security add-generic-password -a "$USER" -s ai.typesafe.desktop-control -U -w
```

Optional environment variables:

- `TSDC_BROWSER`: browser application name used for URL opens, e.g. `ego lite`.
- `TSDC_CONFIDENCE_THRESHOLD`: default `0.82`.
- `TSDC_MAX_ROUTE_COST_USD`: per-routing-call estimated cost cap, default `0.001`.

## Verification semantics

- `verified`: the relevant state was read back and matched.
- `accepted_unverified`: macOS accepted the action, but the target application's
  content could not yet be read back. A visual/app-specific controller must finish verification.
- `blocked`: confidence, target resolution, or deterministic policy failed closed.

TypeSafe supplies a narrow semantic judgment. It never grants permission and never
executes an action by itself.
