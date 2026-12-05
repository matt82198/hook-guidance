// These are schema hints. The installed hooks still judge actual calls and evidence.
const dispatch = [
  "State model on the call (pass model: haiku; lane models are haiku, sonnet or opus).",
  "Own-line markers: TASK: <id>; builds: PURPOSE: this artifact exists to <one-line purpose>; status: real|throwaway|oracle (no trailing period); GH-REQUEST: <what you need>; cite LANE-CONTRACT.md; Haiku briefs: Brief: ~/conductor3/state/briefs/<task-id>.md and Progress: ~/conductor3/state/progress/<task-id>.md.",
  "Work under ~/.claude, ~/scripts, or conductor3 goes to headless agy or codex; override: own-line WORKER-KIND: haiku because <reason> (agy|codex failure or quoted %/429 usage; non-machinery: WORKER-KIND: <haiku|sonnet|opus> because <reason>).",
  "Docs: ~/.claude/docs/hook-usage-brief.md, ~/.claude/docs/worker-roster.md",
].join("\n");
const hints = {
  Agent: dispatch,
  Task: dispatch,
  SendMessage: "If the target has an undrained prior message, wait for lane progress or handback. Put independent work on a disjoint lane.",
};

const evidence = {
  name: "claim-binding",
  text: "Before reporting a state, check fresh main-thread evidence for that exact subject.",
};

export function register(on) {
  for (const [tool, hint] of Object.entries(hints)) {
    on("tool.describe", { tool }, async ($, event, next) => {
      const base = await next(event);
      if (event.provider?.plugin !== "engine" || event.provider?.tier !== "core") return base;
      if (typeof base?.description !== "string") return base;
      const description = base.description.includes(hint)
        ? base.description
        : base.description + "\n\n" + hint;
      return { ...base, description, isDeferred: true };
    });
  }

  on("prompt.context", async ($, event, next) => {
    const base = await next(event);
    if (!Array.isArray(base?.blocks)) return base;
    if (base.blocks.some(block => block.name === evidence.name && block.text === evidence.text)) return base;
    return { ...base, blocks: [...base.blocks, evidence] };
  });
}
