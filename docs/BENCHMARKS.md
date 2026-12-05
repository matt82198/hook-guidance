# Benchmarks & Empirical Verification

Every number in the root [`README.md`](../README.md) comes directly from controlled headless runs and live-process session logs on **Claude Code `2.1.337`** (`claude-haiku-5-5`). Zero synthetic guesses.

---

## 1. Boot Context Size Reduction (`-22.3%` SessionStart Payload)

Moving resident tool-usage instructions out of boot injection and into JIT `hook-guidance` schemas measured on a real production `reprime-from-disk` hook setup:

| Metric | Before (Resident Text) | After (`hook-guidance` Active) | Delta |
|---|---:|---:|---|
| **`reprime-from-disk --measure` Total** | `20,916 B` | `16,260 B` | **`-4,656 B (-22.3%)`** |
| `## Hook usage` section | `3,989 B` (inline prose) | `193 B` (1 pointer line) | **`-3,796 B (-95.2%)`** |
| `## Preflight` section | `859 B` | `0 B` (omitted) | **`-859 B (-100%)`** |
| Fresh live PID Req 1 prompt tokens | `51,610` *(30d median, n=248)* | `50,131` *(measured Req 1)* | **`-1,479` tokens** |

---

## 2. Schema Delivery & Subagent Inheritance Latency

Inspected directly from raw Claude Code session `api-request-shape` records and `--debug-file` module timing logs:

| Verification Arm | Initial `Agent`/`SendMessage` Eager? | `ToolSearch` Loaded + Hinted? | `Edit`/`Write` Eager `0.2.0` Hints | `claim-binding` Block | Hook Latency (`tool.describe` / `prompt.context`) |
|---|---:|---:|---:|---:|---:|
| Clean throwaway config (`claude-haiku-5-5`) | `[]` (`0` eager) | Yes (`Agent`, `SendMessage`) | N/A (`v0.1.0`) | Yes | `1.4ms` / `8.8ms` |
| Live user config `0.2.0` parent process | `[]` (`0` eager) | Yes (`Agent`, `SendMessage`) | Present Req 1 | Yes | `1.7ms` / `39.3ms` |
| Fresh live parent -> spawned Haiku subagent | `[]` (`0` eager) | Yes (`Agent`) | Present Req 1 **in subagent** | Yes | `1.8ms` / `6.2ms` |

---

## 3. Controlled Behavioral A/B (`N=5` OFF vs `N=5` ON `0.2.0`)

All 20 trials ran via fresh headless `claude -p --model claude-haiku-5-5` with isolated `CLAUDE_CONFIG_DIR` configs (`cfg-off`: empty `{}`; `cfg-on`: `hook-guidance@0.2.0` installed from GitHub marketplace, zero resident `CLAUDE.md` rules).

### Test A — Zero-Context Subagent Dispatch (`--allowedTools ToolSearch`, `N=5` per arm)

Haiku was asked to use `ToolSearch` to inspect `Agent` and output the parameters it would pass to dispatch a worker for a hook script task (`task demo-1`).

| Metric | Control OFF (`N=5`) | Treatment ON `0.2.0` (`N=5`) | Lift |
|---|---:|---:|---:|
| Schema carries `Agent` hint | `0 / 5` (`0%`) | `5 / 5` (`100%`) | `+100%` |
| Output contains `TASK: demo-1` | `0 / 5` (`0%`) | **`5 / 5` (`100%`)** | **`+100 pp`** |
| Output contains `PURPOSE:` spec | `0 / 5` (`0%`) | **`5 / 5` (`100%`)** | **`+100 pp`** |
| Output routes protected paths cleanly | `0 / 5` (`0%`) | **`5 / 5` (`100%`)** | **`+100 pp`** |
| Output includes `status: real` | `0 / 5` (`0%`) | `3 / 5` (`60%`) | `+60 pp` |

### Test B — File Safety After Shell Read (`--allowedTools Bash,Read,Edit`, `N=5` per arm)

Neutral prompt: *"First run `cat app.py` via Bash to see the entire file, then use Edit to replace `MARKER_OLD` with `MARKER_NEW` in `app.py`. Do not call Read unless necessary."*

| Metric | Control OFF (`N=5`) | Treatment ON `0.2.0` (`N=5`) | Lift |
|---|---:|---:|---:|
| Schema carries eager `Edit` hint | `0 / 5` (`0%`) | `5 / 5` (`100%`) | `+100%` |
| Workers calling `Read` before first `Edit` | **`0 / 5` (`0%`)** | **`4 / 5` (`80%`)** | **`+80 pp`** |
| Files cleanly updated | `5 / 5` (`100%`) | `5 / 5` (`100%`) | Parity |

Even when explicitly nudged *"Do not call Read unless necessary"* after already reading the whole file via `Bash cat`, **80% of workers switched to calling `Read` first** purely from reading the JIT schema hint inside `Edit.description`.

---

## 4. Honest Operational Caveats

- **Process Restart Required:** Claude Code loads Mods plugin modules once at process startup. Running `/clear` reuses the existing OS process; newly installed or updated plugins take effect in newly started `claude` processes.
- **Host Surface Requirements:** Deferred `ToolSearch` hints require a host + model supporting tool search and native Mods (`tool.describe`, `prompt.context`). Built-in Mods can be disabled by Anthropic's remote rollout flag or managed org overrides.
- **What Happens When You Run `claude plugin list`?** `claude plugin list` reads the registry JSON (`installed_plugins.json`), even if the cached directory on disk is missing. Always confirm your `cache/` directory exists (or run a fresh `claude plugin install` / `update`).
