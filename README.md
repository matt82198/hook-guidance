<p align="center">
  <img src="assets/banner.svg" alt="hook-guidance banner" width="100%" />
</p>

<p align="center">
  <strong>Stop paying the <code>CLAUDE.md</code> context tax on every single turn for tools Claude isn't even calling.</strong><br/>
  Zero-context, Just-In-Time (JIT) behavioral governance for Claude Code powered by native Mods API schema rewriting.
</p>

<p align="center">
  <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-22D3EE.svg?style=flat-square" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Claude%20Code-Mods%20API-818CF8.svg?style=flat-square" alt="Claude Code Mods API" />
  <img src="https://img.shields.io/badge/Boot%20Context--22.3%25%20(-4.6KB)-34D399.svg?style=flat-square" alt="Boot Context -22.3%" />
  <img src="https://img.shields.io/badge/tool.describe%20Latency-1.7ms-FBBF24.svg?style=flat-square" alt="Latency 1.7ms" />
  <img src="https://img.shields.io/badge/Dependencies-Zero-38BDF8.svg?style=flat-square" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/Network%20Hosts-Air--Gapped%20(%5B%5D)-10B981.svg?style=flat-square" alt="Air-Gapped" />
</p>

---

## Why This Exists

Every orchestrator and engineering team hits the exact same wall with AI coding agents:

1. You put tool-usage rules (`"always Read before Edit"`, `"include TASK/PURPOSE headers"`, `"never pile onto an undrained worker"`) into `CLAUDE.md` or `SessionStart`.
2. Those instructions bloat every conversation by **thousands of bytes** — even when the session just wants to read a file or run `pytest`.
3. Worse, once context grows past 50k–100k tokens, **lost-in-the-middle syndrome** kicks in: the rules sit silently at turn 0 while the model hallucinates blind edits at turn 18, gets blocked by a `PreToolUse` validator, and burns another full round-trip retrying.

**`hook-guidance` moves rules out of system prompts and straight into the tool schemas themselves:**

- **Idle sessions pay `0` extra tool-rule bytes.**
- `Agent`, `Task`, and `SendMessage` stay **deferred behind `ToolSearch`** until Claude actually decides to orchestrate — at which point the rule arrives **inside the tool schema**, inches from token generation.
- `Edit` and `Write` carry crisp, single-sentence **Read-first guardrails** right in their definitions so workers stop mistaking `cat` / `grep` / `git diff` output for an actual `Read`.
- `prompt.context` drops a single `1-line` evidence invariant (`claim-binding`) on context rebuild — **not a 4 KB manual.**

---

## Benchmarks *(Measured on Haiku 5.5, Not Vibes)*

No hand-wavy claims — all numbers below are from controlled headless A/B trials (`N=5` OFF vs `N=5` ON `0.2.0`) and live session telemetry. See [`docs/BENCHMARKS.md`](./docs/BENCHMARKS.md) for the complete dataset.

| What We Measured | Without `hook-guidance` | With `hook-guidance` `0.2.0` | Measured Impact |
|---|---:|---:|---:|
| **SessionStart Boot Brief** (`--measure`) | `20,916 B` | `16,260 B` | **`-4,656 B` (`-22.3%`)** |
| **Boot `## Hook usage` Footprint** | `3,989 B` | `193 B` *(1 pointer line)* | **`-95.2%`** |
| **Live Parent Request 1 Tokens** | `51,610` *(30d p50)* | `50,131` *(fresh PID)* | **`-1,479` tokens immediately** |
| **Zero-Context `Agent` Dispatch Markers** | `0 / 5` (`0%`) | **`5 / 5` (`100%`)** | **`+100 pp`** (`TASK`, `PURPOSE`, routing) |
| **Read-First Behavior After `Bash cat`** | `0 / 5` (`0%`) | **`4 / 5` (`80%`)** | **`+80 pp`** *(even when nudged not to Read)* |
| **Spawned Subagent Schema Inheritance** | `0%` *(stale host)* | **`100%`** *(fresh PID)* | `Edit`, `Write`, & `claim-binding` live |
| **Per-Tool Hook Overhead** | `—` | **`1.7 ms`** | Invisible to wall-clock time |

---

## How It Compares

| Pattern | Boot Context Bloat | Seen Right Before Tool Call? | Works in Subagents? | Network / Deps |
|---|---:|---|---|---|
| Stuffing everything in `CLAUDE.md` | **Huge** (`3–10 KB+`) | No (fades in long chats) | Partially | Markdown |
| Relying on `PreToolUse` errors alone | Zero | **Too late** (after a wasted turn) | Yes | Local scripts |
| **⚡ `hook-guidance` (`tool.describe`)** | **Zero** for deferred tools | **Yes — in the tool schema itself** | **Yes (100% inherited)** | **Zero deps · `hosts: 0`** |

---

## Architecture

```mermaid
flowchart LR
    Boot["New Claude Session / Subagent"] -->|"prompt.context (6ms)"| Inv["Injects 1-line claim-binding invariant"]
    Boot -->|"tool.describe (1.7ms)"| Eager["Edit & Write carry Read-first guardrails"]
    Boot -->|"tool.describe (isDeferred: true)"| Lazy["Agent, Task, SendMessage stay off Req 1"]
    Lazy -->|"Claude invokes ToolSearch"| Hydrate["Full dispatch rules arrive JIT inside tools schema"]
    Boot -.->|"Zero network · 0 external hosts"| AirGap["100% Local Worker Sandbox"]
```

---

## 30-Second Quickstart

Install directly from this repository using Claude Code's built-in plugin marketplace CLI:

```bash
# 1. Add the marketplace from GitHub
claude plugin marketplace add matt82198/hook-guidance

# 2. Install for your user profile
claude plugin install hook-guidance@hook-guidance --scope user

# 3. Validate & run the test suite (optional)
claude plugin list
```

> [!IMPORTANT]
> **Restart your running `claude` process after installing or updating.**
> Claude Code loads plugin modules once at process startup — running `/clear` reuses the existing OS process and will not activate a newly installed plugin until a fresh process starts. Once restarted, both the main session and every spawned subagent inherit `hook-guidance` automatically.

---

## Customize in 30 Seconds

No build step. No compiler flags. Just edit the plain object tables at the top of [`plugins/hook-guidance/hooks/register.js`](./plugins/hook-guidance/hooks/register.js):

```js
export const DEFERRED_HINTS = {
  Agent: "State model: haiku | TASK: <id> | PURPOSE: ... before spawning.",
  Task:  "State model: haiku | TASK: <id> | PURPOSE: ... before spawning.",
  SendMessage: "Wait for lane handback if prior message is undrained.",
};

export const EAGER_HINTS = {
  Edit: "cat/grep/git diff do not satisfy Read: call Read on exact file_path first.",
  Write: "Call Read before overwriting existing files; write new files directly.",
};
```

Then validate and run the isolated `claude-code/testing` suite — zero network, zero API key required:

```bash
claude plugin validate plugins/hook-guidance
claude plugin test plugins/hook-guidance
```

---

## Honest Engineering Notes

Because every 1,000-star README deserves at least 5% brutal honesty:

- **Mods API Surface:** Built on Claude Code's native plugin Mods runtime (`hooks/hooks.json` `"modules"`, `tool.describe`, and `prompt.context`). Requires a Claude Code version with Mods + `ToolSearch` enabled (verified empirically on `2.1.337`).
- **Schema Hints Guide — Validators Still Enforce:** Think of `hook-guidance` as the high-leverage front-end companion to hard deterministic hooks (`PreToolUse` / `Stop`). It pushed `Read`-first compliance from `0/5 → 4/5` and zero-context dispatch markers from `0/5 → 5/5`, eliminating 80–100% of rookie retries before validators ever have to bark.
- **Air-Gapped by Design:** Zero network calls or external hosts (`claude plugin validate` reports `hosts.named: []`) — literally cannot phone home.

---

## Repository Layout

```text
.
├── .claude-plugin/
│   └── marketplace.json               # Marketplace catalog manifest
├── assets/
│   └── banner.svg                     # Hero banner
├── docs/
│   └── BENCHMARKS.md                  # Full A/B methodology & telemetry
├── plugins/
│   └── hook-guidance/
│   │   ├── .claude-plugin/
│   │   │   ├── plugin.json            # Plugin manifest (v0.2.0, MIT)
│   │   │   └── icon.png               # 512x512 directory listing icon
│       ├── hooks/hooks.json           # Native Mods module registration
│       ├── hooks/register.js          # Core JIT governance implementation (~65 lines)
│       ├── guidance.test.ts           # Automated claude-code/testing test suite
│       └── README.md                  # Plugin reference
├── LICENSE                            # MIT License
└── README.md                          # You are here
```

---

## License

Released under the [MIT License](./LICENSE). Clone it, gut the rules, drop in your own team's invariants, and stop stuffing `CLAUDE.md` with essays nobody reads after turn 12.
