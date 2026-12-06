# hook-guidance (`v0.4.0`)

Claude Code Mods plugin implementing **zero-context, Just-In-Time (JIT) behavioral governance**:

- **`tool.describe` (Deferred via `ToolSearch`):** `Agent`, `Task`, `SendMessage` (`isDeferred: true`) — zero upfront context tokens when idle; full dispatch discipline and worker routing pointers arrive automatically in the expanded schema upon discovery.
- **`tool.describe` (Eager file-safety & shell hard-stops):**
  - `Edit`, `Write` (native placement preserved) — clarifies why `Read` is required before `Edit` or overwriting `Write`, cutting blind-edit habits right at call composition.
  - `Bash`, `PowerShell` (native placement preserved) — attaches hard-stop guardrails (local `npm publish`, `git push --force`/history rewrite, production deploys, spending money, unrecoverable mass deletes, weakening/bypassing safety gates, external outreach) so models stop and confirm with the user first.
- **`tool.call` (Targeted unread-file `Read` cues):** Tracks successful `Read` calls per conversation and `agentId` (resetting on `session.start` / `agent.spawn`), and appends a crisp one-line `Read` cue when `Bash`, `PowerShell`, or `Grep` touches an existing unread file.
- **`prompt.context`:** Appends a single idempotent `claim-binding` invariant on startup / clear / rebuild.
- **`CAPABILITIES`:** Exports `Object.freeze(["dispatch-hints", "claim-binding", "unread-read-cue", "grants-hard-stops", "worker-routing"])` so downstream boot hooks can fail closed and slim down safely.

## Quick Install

```bash
claude plugin marketplace add matt82198/hook-guidance
claude plugin install hook-guidance@hook-guidance --scope user
```

Optional companion plugin for JIT codebase map discovery (`Agent` / `Task`):

```bash
claude plugin install maps@hook-guidance --scope user
```

Then **restart Claude Code** (plugin modules load once at process startup; `/clear` alone does not load newly installed mods).

## Validate & Test Locally

```bash
claude plugin validate plugins/hook-guidance
claude plugin test plugins/hook-guidance
```

## Customization

Edit the top-level constants in [`hooks/register.js`](./hooks/register.js) (`CAPABILITIES`, `DISPATCH_HINT`, `HARD_STOPS_HINT`, `DEFERRED_HINTS`, `EAGER_HINTS`, `EVIDENCE_INVARIANT`) and update [`guidance.test.ts`](./guidance.test.ts).
