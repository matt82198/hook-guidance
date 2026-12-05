# hook-guidance (`v0.2.0`)

Claude Code Mods plugin implementing **zero-context, Just-In-Time (JIT) behavioral governance**:

- **`tool.describe` (Deferred via `ToolSearch`):** `Agent`, `Task`, `SendMessage` (`isDeferred: true`) — zero upfront context tokens when idle; full dispatch discipline arrives automatically in the expanded schema upon discovery.
- **`tool.describe` (Eager file-safety hints):** `Edit`, `Write` (native placement preserved) — clarifies why `Read` is required before `Edit` or overwriting `Write`, cutting blind-edit habits right at call composition.
- **`prompt.context`:** Appends a single idempotent `claim-binding` invariant on startup / clear / rebuild.

## Quick Install

```bash
claude plugin marketplace add matt82198/hook-guidance
claude plugin install hook-guidance@hook-guidance --scope user
```

Then **restart Claude Code** (plugin modules load once at process startup; `/clear` alone does not load newly installed mods).

## Validate & Test Locally

```bash
claude plugin validate plugins/hook-guidance
claude plugin test plugins/hook-guidance
```

## Customization

Edit the top-level maps in [`hooks/register.js`](./hooks/register.js) (`DEFERRED_HINTS`, `EAGER_HINTS`, `EVIDENCE_INVARIANT`) and update [`guidance.test.ts`](./guidance.test.ts).
