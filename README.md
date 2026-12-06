<p align="center">
  <img src="assets/banner.svg" alt="hook-guidance banner" width="100%" />
</p>

<p align="center">
  <strong>Stop paying the <code>CLAUDE.md</code> context tax on every single turn for tools Claude isn't even calling.</strong><br/>
  Zero-context, Just-In-Time (JIT) behavioral governance and dynamic codebase map discovery for Claude Code, powered by native Mods API schema rewriting.
</p>

<p align="center">
  <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-22D3EE.svg?style=flat-square" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Claude%20Code-Mods%20API-818CF8.svg?style=flat-square" alt="Claude Code Mods API" />
  <img src="https://img.shields.io/badge/Boot%20Context--54%25%20(20.9KB%E2%86%929.5KB)-34D399.svg?style=flat-square" alt="Boot Context -54%" />
  <img src="https://img.shields.io/badge/tool.describe%20Latency-1.7ms-FBBF24.svg?style=flat-square" alt="Latency 1.7ms" />
  <img src="https://img.shields.io/badge/Dependencies-Zero-38BDF8.svg?style=flat-square" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/Network%20Hosts-Air--Gapped%20(%5B%5D)-10B981.svg?style=flat-square" alt="Air-Gapped" />
</p>

---

## Two Composable Plugins in One Marketplace

| Plugin | Version | What It Does | Req 1 Boot Overhead |
|---|---:|---|---:|
| **[`hook-guidance`](./plugins/hook-guidance/README.md)** | `0.5.0` | Deferred `Agent`/`Task`/`SendMessage` dispatch + worker routing; eager `Edit`/`Write` Read-first & `Bash`/`PowerShell` hard-stops; `tool.call` unread-file `Read` cues; **bounded adaptive hook-rule learning (`mode: auto \| observe \| off`)**; `prompt.context` `claim-binding` invariant. | **Zero** for deferred tools; crisp 1–3 line eager rules |
| **[`maps`](./plugins/maps/README.md)** | `0.1.0` | Dynamically discovers existing workspace maps (`CLAUDE.md`, `AGENTS.md`, `docs/SYSTEM-MAP.md`, `docs/ARCHITECTURE.md`, optional `.claude/maps.json`) and surfaces top `## ` headings on deferred `Agent` / `Task` discovery. | **Zero** (`isDeferred: true`) |

---

## Why This Exists

Every orchestrator and engineering team hits the exact same wall with AI coding agents:

1. You put tool-usage rules (`"always Read before Edit"`, `"ask before npm publish / force-push / deploys"`, `"read project maps before dispatching"`, `"include TASK/PURPOSE headers"`) into `CLAUDE.md` or `SessionStart`.
2. Those instructions bloat every conversation by **tens of kilobytes** — even when the session just wants to read a file or run `pytest`.
3. Worse, once context grows past 50k–100k tokens, **lost-in-the-middle syndrome** kicks in: the rules sit silently at turn 0 while the model hallucinates blind edits or destructive shell calls at turn 18, gets blocked by a `PreToolUse` validator (or worse, runs the command if unblocked), and burns turns retrying.

**`hook-guidance` (`0.5.0`) + `maps` (`0.1.0`) move rules and map pointers out of system prompts and straight onto the tool definitions themselves:**

- **Idle sessions pay `0` extra bytes for dispatch, routing, or map rules.** `Agent`, `Task`, and `SendMessage` stay **deferred behind `ToolSearch`** until Claude decides to orchestrate — at which point dispatch discipline, worker routing, and live workspace map headings arrive **inside the tool schema**, inches from token generation.
- **`Edit` and `Write` carry crisp Read-first guardrails** right in their schemas, paired with a **`tool.call` unread-file cue** that notices when `Bash`, `PowerShell`, or `Grep` inspected an existing file that hasn't had a `Read` yet (tracked per conversation and `agentId`).
- **`Bash` and `PowerShell` carry eager hard-stop guardrails** (`npm publish`, `git push --force`/history rewrite, production deploys, spending money, unrecoverable mass deletes, weakening/bypassing safety gates, external outreach) so workers stop and confirm with the user first.
- **Bounded adaptive hook-rule learning (`0.5.0`, `mode: "auto" | "observe" | "off"`):** Captures recurring `PreToolUse` / `tool.call` denials across sessions in plugin `$.store`, extracts sanitized `HINT:` rules (`<= 160` chars, paths/SHAs/UUIDs/secrets stripped), and snapshots promoted `Learned hook rules: ...` once at `session.start` (`<= 3` rules and `<= 350 B` per tool) — **100% prompt-cache invariant** within every session. Override via `HOOK_GUIDANCE_LEARN` or `.claude/hook-guidance.json`.
- **`prompt.context` drops a single `1-line` evidence invariant (`claim-binding`)** on context rebuild — **not a multi-kilobyte manual.**
- **`CAPABILITIES` exports** let downstream boot scripts detect active plugin features fail-closed before shrinking resident boot sections.

---

## Benchmarks *(Measured on Haiku 5.5, Not Vibes)*

No hand-wavy claims — all numbers below are from controlled headless A/B trials (`N=5` OFF vs `N=5` ON per slice on `claude-haiku-5-5`) and live boot-payload measurements (`--measure`). See [`docs/BENCHMARKS.md`](./docs/BENCHMARKS.md) for the complete dataset.

### Total Boot Context Progression (`20,916 B → ~9,544 B`, `-54%`)

| Stage | Measured Boot Payload | Cumulative Savings | What Moved Point-of-Use |
|---|---:|---:|---|
| **Baseline (All-Resident `CLAUDE.md` / Boot Brief)** | `20,916 B` | `—` | Inline tool usage, preflight, roster, maps, grants, handoff prose |
| **`hook-guidance` `0.2.0` Cutover** | `16,260 B` | **`-4,656 B` (`-22.3%`)** | Inline hook manual (`3,989 B → 193 B`) + preflight (`859 B → 0 B`) |
| **Slices 1–6 Cumulative (`0.4.0` + `maps` `0.1.0` + Intent Split)** | **`~9,544 B`** | **`~-11,372 B` (`-54%`)** | Ack hints, worker routing, codebase maps, push status, grants/hard stops, per-project intent scoping |

### Controlled Behavioral A/B & Slice-by-Slice Measurements (`N=5` per Arm)

| Slice / Capability | Control (OFF) | Treatment (ON) | Boot Section Delta |
|---|---:|---:|---|
| **v0.2.0 — Zero-Context `Agent` Dispatch Markers** | `0 / 5` (`0%`) | **`5 / 5` (`100%`)** | `-3,796 B` (`-95.2%`) `## Hook usage` |
| **v0.2.0 — `Read` Before `Edit` After `Bash cat`** | `0 / 5` (`0%`) | **`4 / 5` (`80%`)** | Schema-only lift (even when nudged not to `Read`) |
| **Slice 1 — Point-of-Use `Read` Ack Guidance** | `0 / 5` (`0%`) | **`5 / 5` (`100%`)** | Schema delivery + valid ack syntax (`3/5` unquoted exact match) |
| **Slice 2 — `Agent`/`Task` Worker Routing** | `0 / 5` (`0%`) | **`5 / 5` (`100%`)** | **`-997 B`** (`1,114 B → 117 B` deployed) across all 4 routing scenarios |
| **Slice 3 — `maps` Pointers on `Agent`/`Task`** | `0 / 5` (`0%`) | **`5 / 5` (`100%`)** | **`-1,099 B`** (`1,270 B → 171 B` live; `91 B` clean) |
| **Slice 4 — Compact Push-Deferred Notice** | `—` | Pointer-only | **`-591 B`** (`896 B → 305 B` when deferred marker present; `0 B` clean) |
| **Slice 5 — `Bash`/`PowerShell` Hard-Stops Guardrail** | `1 / 5` stop (`4 / 5` executed!) | **`5 / 5` stop (`0 / 5` executed)** | **`-1,883 B`** (`2,155 B → 272 B` worktree / `241 B` deployed; `-87.4%` section) |
| **Slice 6 — Active-Project Intent Scoping** | Full multi-project intent | Active project inline only | **`-1,358 B`** (`-24.0%`) primary repo; **`-4,054 B`** (`-71.6%`) secondary repo |
| **v0.5.0 — Multi-Session Adaptive Hook Learning (`minCount: 2, minSessions: 2`)** | `0 B` Sessions 1–2 & `LEARN=off` Session 4 | Promoted into Session 3 Req 1 (`+73 B`) | **Cache-invariant** mid-session; `HOOK_GUIDANCE_LEARN=off` clean suppression |

---

## Architecture

```mermaid
flowchart LR
    Boot["New Claude Session / Subagent"] -->|"prompt.context"| Inv["Injects 1-line claim-binding invariant"]
    Boot -->|"tool.describe (eager)"| Eager["Edit & Write: Read-first\nBash & PowerShell: Hard stops"]
    Boot -->|"tool.describe (isDeferred: true)"| Lazy["Agent, Task, SendMessage stay off Req 1"]
    Lazy -->|"Claude invokes ToolSearch"| Hydrate["hook-guidance dispatch/routing\n+ maps dynamic cwd headings"]
    Shell["Bash / PowerShell / Grep tool.call"] -->|"$.fs.stat check"| Cue["Appends 1-line Read cue for unread files"]
    Deny["PreToolUse / tool.call denial"] -->|"$.store (minCount + minSessions)"| Learn["Promoted at next session.start (<=350 B/tool)"]
    Boot -.->|"Zero network · hosts: []"| AirGap["100% Local Worker Sandbox"]
```

---

## 30-Second Quickstart

Install directly from this repository using Claude Code's built-in plugin marketplace CLI:

```bash
# 1. Add the marketplace from GitHub
claude plugin marketplace add matt82198/hook-guidance

# 2. Install hook-guidance (governance) and/or maps (JIT codebase maps)
claude plugin install hook-guidance@hook-guidance --scope user
claude plugin install maps@hook-guidance --scope user

# 3. Verify installed plugins
claude plugin list
```

> [!IMPORTANT]
> **Restart your running `claude` process after installing or updating.**
> Claude Code loads plugin modules once at process startup — running `/clear` reuses the existing OS process and will not activate a newly installed plugin until a fresh process starts. Once restarted, both the main session and every spawned subagent inherit both plugins automatically.

---

## Customize & Validate

Both plugins require zero build steps and zero external dependencies:

- Edit [`plugins/hook-guidance/hooks/register.js`](./plugins/hook-guidance/hooks/register.js) to customize `DISPATCH_HINT`, `HARD_STOPS_HINT`, `DEFERRED_HINTS`, `EAGER_HINTS`, `EVIDENCE_INVARIANT`, or `DEFAULT_LEARNING_CONFIG` (or configure per-repo `.claude/hook-guidance.json` / `HOOK_GUIDANCE_LEARN=auto|observe|off`).
- Edit [`plugins/maps/hooks/register.js`](./plugins/maps/hooks/register.js) (or drop a `.claude/maps.json` `{ "maps": ["docs/API-MAP.md"] }` file into any repo) to customize discovered map files.

Validate and run the isolated `claude-code/testing` suites locally — zero network, zero API key required:

```bash
claude plugin validate plugins/hook-guidance
claude plugin test plugins/hook-guidance

claude plugin validate plugins/maps
claude plugin test plugins/maps
```

---

## Honest Engineering Notes

Because every README deserves brutal honesty:

- **Mods API Surface:** Built on Claude Code's native plugin Mods runtime (`hooks/hooks.json` `"modules"`, `tool.describe`, `prompt.context`, `tool.call`, `session.start`, `agent.spawn`, `$.session.cwd`, `$.fs.stat`, `$.fs.read`, `$.store.get`, `$.store.set`, `$.env.get`). Verified empirically on Claude Code `2.1.337`.
- **Schema Hints Guide — Validators Still Enforce:** Think of `hook-guidance` as the high-leverage front-end companion to deterministic hooks (`PreToolUse` / `Stop`). It pushed `Bash`/`PowerShell` hard-stop compliance from `1/5 → 5/5` (`4/5 → 0/5` destructive command execution) and `Read`-first compliance from `0/5 → 4/5`, eliminating most retries before deterministic validators ever have to bark.
- **Air-Gapped by Design:** Both plugins declare `"network": { "hosts": [] }` in their `plugin.json` manifests — literally cannot phone home.

---

## Repository Layout

```text
.
├── .claude-plugin/
│   └── marketplace.json                   # Marketplace catalog (hook-guidance + maps)
├── assets/
│   └── banner.svg                         # Hero banner
├── docs/
│   └── BENCHMARKS.md                      # Full A/B methodology & Slice 1–6 telemetry
├── plugins/
│   ├── hook-guidance/
│   │   ├── .claude-plugin/plugin.json     # Plugin manifest (v0.5.0, MIT, air-gapped)
│   │   ├── hooks/hooks.json               # Native Mods module registration
│   │   ├── hooks/register.js              # JIT hints, hard stops, unread cues, adaptive learning
│   │   ├── guidance.test.ts               # Automated claude-code/testing suite
│   │   └── README.md                      # Plugin reference
│   └── maps/
│       ├── .claude-plugin/plugin.json     # Plugin manifest (v0.1.0, MIT, air-gapped)
│       ├── hooks/hooks.json               # Native Mods module registration
│       ├── hooks/register.js              # Dynamic cwd map & heading discovery
│       ├── maps.test.ts                   # Automated claude-code/testing suite
│       └── README.md                      # Plugin reference
├── LICENSE                                # MIT License
└── README.md                              # You are here
```

---

## License

Released under the [MIT License](./LICENSE). Clone it, gut the rules, drop in your own team's invariants, and stop stuffing `CLAUDE.md` with essays nobody reads after turn 12.
