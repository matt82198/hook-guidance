# hook-guidance (`v0.5.0`)

Claude Code Mods plugin implementing **zero-context, Just-In-Time (JIT) behavioral governance and bounded adaptive hook-rule learning**:

- **`tool.describe` (Deferred via `ToolSearch`):** `Agent`, `Task`, `SendMessage` (`isDeferred: true`) — zero upfront context tokens when idle; full dispatch discipline and worker routing pointers arrive automatically in the expanded schema upon discovery.
- **`tool.describe` (Eager file-safety & shell hard-stops):**
  - `Edit`, `Write` (native placement preserved) — clarifies why `Read` is required before `Edit` or overwriting `Write`, cutting blind-edit habits right at call composition.
  - `Bash`, `PowerShell` (native placement preserved) — attaches hard-stop guardrails (local `npm publish`, `git push --force`/history rewrite, production deploys, spending money, unrecoverable mass deletes, weakening/bypassing safety gates, external outreach) so models stop and confirm with the user first.
- **`tool.call` (Targeted unread-file `Read` cues):** Tracks successful `Read` calls per conversation and `agentId` (resetting on `session.start` / `agent.spawn`), and appends a crisp one-line `Read` cue when `Bash`, `PowerShell`, or `Grep` touches an existing unread file.
- **Bounded Adaptive Hook-Rule Learning (`v0.5.0`):** Learns recurring `PreToolUse` / `tool.call` policy denials across sessions in plugin `$.store` and promotes compact `Learned hook rules: ...` lines into matching tool schemas on future sessions — keeping active schemas **prompt-cache invariant** within every session.
- **`prompt.context`:** Appends a single idempotent `claim-binding` invariant on startup / clear / rebuild.
- **`CAPABILITIES`:** Exports `Object.freeze(["dispatch-hints", "claim-binding", "unread-read-cue", "grants-hard-stops", "worker-routing", "adaptive-learning"])` so downstream boot hooks can fail closed and slim down safely.

## Adaptive Hook-Rule Learning (`v0.5.0`)

When deterministic `PreToolUse` or Mod hooks deny a tool call repeatedly across sessions, `hook-guidance` turns those denials into short point-of-use reminders so models stop hitting the same wall on turn 1 of future sessions:

- **Modes (`mode`):**
  - `"auto"` *(default)* — records sanitized policy denials in `$.store` and injects promoted `Learned hook rules: ...` into matching tool schemas at the next session start.
  - `"observe"` — records and accumulates denials in `$.store` without injecting any `Learned hook rules:` lines into tool schemas (useful for dry-run telemetry).
  - `"off"` — suppresses both store writes and schema injection (while keeping any previously stored rules intact).
- **Precedence:** Environment variable `HOOK_GUIDANCE_LEARN` (`auto` | `observe` | `off`, read via `$.env.get`) overrides `.claude/hook-guidance.json` `learning.mode`.
- **`HINT:` Hook Convention:** Hooks that include a dedicated `HINT: <one-line rule>` line get that line extracted first; otherwise `extractDenialRule` falls back to the first sanitized single-line sentence. Windows/POSIX paths, long hex/SHAs, UUIDs, and secret tokens are stripped (`<= 160` chars), and ordinary non-policy errors (`File does not exist`, `ENOENT`, `Exit code ...`, `command not found`, `String to replace not found`) are ignored.
- **Prompt-Cache Safety:** Promoted rules are snapshotted **once** at `session.start` (or lazily before the first `tool.describe` / `tool.call`). Denials occurring mid-session never mutate active tool schemas until the next session.
- **Strict Bounds & Placement:**
  - Store bounded to `64` entries max, `8` distinct sessions per entry, and `ttlDays` (`14`) expiry.
  - Per-tool schema budget capped at `maxRulesPerTool` (`3`) and `maxBytesPerTool` (`350` UTF-8 bytes), appended idempotently.
  - Preserves deferred placement (`isDeferred: true`) on `Agent`, `Task`, `SendMessage` and eager placement on `Edit`, `Write`, `Read`, `Bash`, `PowerShell`, `Grep`, `Glob` (tools like `Read`, `Grep`, `Glob` remain untouched when no learned rule exists).

### Optional `.claude/hook-guidance.json`

Drop `.claude/hook-guidance.json` under your workspace root to customize adaptive learning thresholds (all fields optional):

```json
{
  "learning": {
    "mode": "auto",
    "minCount": 3,
    "minSessions": 2,
    "maxRulesPerTool": 3,
    "maxBytesPerTool": 350,
    "ttlDays": 14
  }
}
```

Or override the mode per session via environment variable:

```bash
HOOK_GUIDANCE_LEARN=observe claude
HOOK_GUIDANCE_LEARN=off claude
```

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

Edit the top-level constants in [`hooks/register.js`](./hooks/register.js) (`CAPABILITIES`, `DEFAULT_LEARNING_CONFIG`, `DISPATCH_HINT`, `HARD_STOPS_HINT`, `DEFERRED_HINTS`, `EAGER_HINTS`, `EVIDENCE_INVARIANT`) and update [`guidance.test.ts`](./guidance.test.ts).
