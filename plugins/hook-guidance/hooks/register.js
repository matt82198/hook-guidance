// Just-In-Time (JIT) tool-schema guidance and per-conversation evidence invariant.
// Rules travel with the tool definitions themselves — zero resident CLAUDE.md bloat when idle.

export const DISPATCH_HINT = [
  "State the subagent model explicitly on every dispatch (default fast tier: model: haiku; pick sonnet or opus only when justified).",
  "Pin clear structured headers in the prompt: TASK: <id>; PURPOSE: <one-line deliverable & real|throwaway|oracle>; target files/branch; explicit verification command.",
  "Prefer read-only recon first unless edits are explicitly scoped, and return concise file paths + test exit results.",
].join("\n");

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
};

export const EVIDENCE_INVARIANT = {
  name: "claim-binding",
  text: "Before reporting a state, check fresh main-thread evidence for that exact subject.",
};

/** Register native Claude Code Mods handlers (`tool.describe` + `prompt.context`). */
export function register(on) {
  const registerDescribe = (table, defer) => {
    for (const [tool, hint] of Object.entries(table)) {
      on("tool.describe", { tool }, async ($, event, next) => {
        const base = await next(event);
        if (event?.provider?.plugin !== "engine" || event?.provider?.tier !== "core") return base;
        if (typeof base?.description !== "string") return base;
        const description = base.description.includes(hint)
          ? base.description
          : `${base.description}\n\n${hint}`;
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
}
