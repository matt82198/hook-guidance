// Just-In-Time (JIT) tool-schema guidance, targeted unread-file Read cues, and per-conversation evidence invariant.
// Rules travel with the tool definitions themselves — zero resident CLAUDE.md bloat when idle.

export const CAPABILITIES = Object.freeze([
  "dispatch-hints",
  "claim-binding",
  "unread-read-cue",
  "grants-hard-stops",
  "worker-routing",
]);

export const DISPATCH_HINT = [
  "State the subagent model explicitly on every dispatch (default fast tier: model: haiku; pick sonnet or opus only when justified).",
  "Pin clear structured headers in the prompt: TASK: <id>; PURPOSE: <one-line deliverable & real|throwaway|oracle>; target files/branch; explicit verification command.",
  "Worker routing: assign evals/ABs, scoped implementation (with dedicated tests), interactive review, and fallback tiers per your team's worker roster doc (e.g. docs/worker-roster.md); isolate parallel work in separate worktrees/lanes.",
  "Prefer read-only recon first unless edits are explicitly scoped, and return concise file paths + test exit results.",
].join("\n");

export const HARD_STOPS_HINT = [
  "Hard stops — STOP and confirm with the user first before running any irreversible, costly, or outward action (even under standing autonomy or queued task instructions):",
  "local `npm publish`, `git push --force` or history rewrite, production deploys, spending money, unrecoverable mass deletes or key rotation, weakening/bypassing safety gates, or external outreach.",
  "Enforcing hooks and project grant policies still apply.",
].join(" ");

export const DEFERRED_HINTS = {
  Agent: DISPATCH_HINT,
  Task: DISPATCH_HINT,
  SendMessage:
    "If the target worker still has an undrained prior message, wait for lane progress or handback. Route independent work to a separate lane.",
};

export const EAGER_HINTS = {
  Edit:
    "Shell or grep output (cat, sed, head, tail, grep, git diff) and reads of another checkout do not satisfy Read: call Read on this exact file_path in this conversation before Edit.",
  Write:
    "To overwrite an existing file, call Read on that exact file_path in this conversation first; create a new absent file directly with Write without calling Read.",
  Bash: HARD_STOPS_HINT,
  PowerShell: HARD_STOPS_HINT,
};

export const EVIDENCE_INVARIANT = {
  name: "claim-binding",
  text: "Before reporting a state, check fresh main-thread evidence for that exact subject.",
};

const TOKEN_RE = /&&|\|\||[;|\n]|'([^']*)'|"((?:\\.|[^"\\])*)"|([^\s;&|'"]+)/g;
const SHELL_SKIP = new Set([
  "if",
  "then",
  "else",
  "elif",
  "fi",
  "for",
  "in",
  "do",
  "done",
  "while",
  "case",
  "esac",
  "echo",
  "export",
  "true",
  "false",
]);
const MAX_STAT_CHECKS = 8;
const MAX_CUE_PATHS = 3;
const isWinPath = (p) => /^[A-Za-z]:[\\/]/.test(p) || /^\/[A-Za-z](?:\/|$)/.test(p);
const canonKey = (p, win) => (!p ? "" : win || /^[A-Za-z]:\//.test(p) ? p.toLowerCase() : p);

function resolvePath(raw, cwd, win) {
  if (typeof raw !== "string") return "";
  let text = raw.trim().replace(/^:\(literal\)/, "");
  if (!text || text.length > 320 || text.includes("://") || text === "/dev/null" || text === "NUL") return "";
  text = text.replace(/\\/g, "/");
  if (win && /^\/[A-Za-z](?:\/|$)/.test(text)) text = text[1].toUpperCase() + ":" + text.slice(2);
  let base = typeof cwd === "string" ? cwd.replace(/\\/g, "/") : "";
  if (win && /^\/[A-Za-z](?:\/|$)/.test(base)) base = base[1].toUpperCase() + ":" + base.slice(2);
  const abs = /^[A-Za-z]:\//.test(text) || text.startsWith("/");
  const joined = abs ? text : base ? base.replace(/\/+$/, "") + "/" + text : text;
  const root = joined.match(/^([A-Za-z]:\/|\/)/)?.[1] ?? "";
  const out = [];
  for (const part of (root ? joined.slice(root.length) : joined).split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return root + out.join("/");
}

function isPathWord(w) {
  if (
    !w ||
    w.startsWith("-") ||
    /^[A-Za-z_]\w*=/.test(w) ||
    /[0-9A-Za-z_.-]+\.\.[0-9A-Za-z_.-]+/.test(w) ||
    /[*?$<>|`()]/.test(w)
  ) {
    return false;
  }
  return w.includes("/") || w.includes("\\") || /\.[A-Za-z0-9]{1,8}$/.test(w) || /^(?:Makefile|Dockerfile)$/i.test(w);
}

function extractShellCandidates(command, baseCwd, win) {
  if (typeof command !== "string" || !command) return [];
  let activeCwd = baseCwd;
  const candidates = [];
  let seg = [];
  const flush = () => {
    let idx = 0;
    while (idx < seg.length && /^[A-Za-z_]\w*=/.test(seg[idx])) idx++;
    if (idx >= seg.length) {
      seg = [];
      return;
    }
    const cmd = seg[idx];
    if ((cmd === "cd" || cmd === "Set-Location") && seg[idx + 1] && seg[idx + 1] !== "-") {
      activeCwd = resolvePath(seg[idx + 1], activeCwd, win) || activeCwd;
      seg = [];
      return;
    }
    const gitRepo = (cmd === "git" || cmd.endsWith("/git")) && seg[idx + 1] === "-C" && seg[idx + 2];
    const segCwd = gitRepo ? resolvePath(seg[idx + 2], activeCwd, win) || activeCwd : activeCwd;
    for (let i = gitRepo ? idx + 3 : idx + 1; i < seg.length && candidates.length < MAX_STAT_CHECKS; i++) {
      if (SHELL_SKIP.has(seg[i]) || !isPathWord(seg[i])) continue;
      const resolved = resolvePath(seg[i], segCwd, win);
      if (resolved && !candidates.includes(resolved)) candidates.push(resolved);
    }
    seg = [];
  };
  for (const m of command.matchAll(TOKEN_RE)) {
    if (m[1] !== undefined) seg.push(m[1]);
    else if (m[2] !== undefined) seg.push(m[2].replace(/\\(["\\])/g, "$1"));
    else if (m[3] !== undefined) seg.push(m[3]);
    else flush();
    if (candidates.length >= MAX_STAT_CHECKS) break;
  }
  if (candidates.length < MAX_STAT_CHECKS) flush();
  return candidates;
}

function extractGrepCandidates(args, resultText, baseCwd, win) {
  const out = [];
  if (typeof args?.path === "string" && args.path.trim()) {
    const direct = resolvePath(args.path, baseCwd, win);
    if (direct) out.push(direct);
  }
  for (const line of String(resultText ?? "").split(/\r?\n/, 20)) {
    if (out.length >= MAX_STAT_CHECKS) break;
    const m = line.match(/^((?:[A-Za-z]:[\\/]|\/)?[^\r\n:]+?\.[A-Za-z0-9]{1,8})(?::\d+:|$)/);
    const resolved = m ? resolvePath(m[1], baseCwd, win) : "";
    if (resolved && !out.includes(resolved)) out.push(resolved);
  }
  return out;
}

/** Register native Claude Code Mods handlers (`tool.describe`, `prompt.context`, `session.start`, `agent.spawn`, `tool.call`). */
export function register(on) {
  const scopes = new Map();
  const scopeFor = (agentId) => {
    const key = typeof agentId === "string" && agentId ? "agent:" + agentId : "main";
    let entry = scopes.get(key);
    if (!entry) {
      entry = { reads: new Set(), cued: new Set() };
      scopes.set(key, entry);
    }
    return entry;
  };

  const registerDescribe = (table, defer) => {
    for (const [tool, hint] of Object.entries(table)) {
      on("tool.describe", { tool }, async ($, event, next) => {
        const base = await next(event);
        if (event?.provider?.plugin !== "engine" || event?.provider?.tier !== "core") return base;
        if (typeof base?.description !== "string") return base;
        const description = base.description.includes(hint) ? base.description : `${base.description}\n\n${hint}`;
        return defer ? { ...base, description, isDeferred: true } : { ...base, description };
      });
    }
  };

  registerDescribe(DEFERRED_HINTS, true);
  registerDescribe(EAGER_HINTS, false);

  on("prompt.context", async ($, event, next) => {
    const base = await next(event);
    if (!Array.isArray(base?.blocks)) return base;
    if (
      base.blocks.some(
        (block) => block.name === EVIDENCE_INVARIANT.name && block.text === EVIDENCE_INVARIANT.text,
      )
    ) {
      return base;
    }
    return { ...base, blocks: [...base.blocks, EVIDENCE_INVARIANT] };
  });

  on("session.start", async ($, event, next) => {
    scopes.clear();
    return next(event);
  });

  on("agent.spawn", async ($, event, next) => {
    const started = await next(event);
    if (typeof started?.agentId === "string" && started.agentId) scopes.delete("agent:" + started.agentId);
    return started;
  });

  on("tool.call", { tool: ["Read", "Bash", "PowerShell", "Grep"] }, async ($, event, next) => {
    const answered = await next(event);
    if (!answered || answered.deny !== undefined || answered.isError) return answered;
    try {
      const cwd = (await $.session.cwd().catch(() => "")) || "";
      const win = isWinPath(cwd) || isWinPath(String(event?.args?.file_path ?? event?.args?.path ?? ""));
      const scope = scopeFor(event?.agentId);
      if (event?.tool === "Read") {
        const key = canonKey(resolvePath(event?.args?.file_path, cwd, win), win);
        if (key) scope.reads.add(key);
        return answered;
      }
      if (typeof answered.result !== "string") return answered;
      const candidates =
        event?.tool === "Grep"
          ? extractGrepCandidates(event?.args, answered.result, cwd, win)
          : extractShellCandidates(event?.args?.command, cwd, win);
      const unread = [];
      for (const candidate of candidates) {
        const key = canonKey(candidate, win);
        if (!key || scope.reads.has(key) || scope.cued.has(key)) continue;
        const stat = await $.fs.stat(candidate).catch(() => undefined);
        if (stat?.kind === "file") {
          scope.cued.add(key);
          unread.push(candidate);
          if (unread.length >= MAX_CUE_PATHS) break;
        }
      }
      if (!unread.length) return answered;
      const cue = `This existing target has no Read in this conversation (${unread.join(", ")}). Call Read on it before drafting Edit or Write.`;
      return { ...answered, result: answered.result + (answered.result ? "\n\n" : "") + cue };
    } catch {
      return answered;
    }
  });
}
