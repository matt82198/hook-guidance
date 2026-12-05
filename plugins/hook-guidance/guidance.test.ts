import { expect, test } from "claude-code/testing";
import { register } from "./hooks/register.js";

const core = { plugin: "engine", tier: "core" } as const;
const evidence = "Before reporting a state, check fresh main-thread evidence for that exact subject.";

test("discovered built-ins carry their own instruction before call composition", async ($, on) => {
  on("tool.describe", (_, event) => ({ description: event.description + " from another hook" }));
  for (const [tool, hint] of [
    ["Agent", "PURPOSE: this artifact exists to"],
    ["Task", "PURPOSE: this artifact exists to"],
    ["SendMessage", "undrained prior message"],
  ]) {
    const schema = await $.tool.describe({ tool, description: "Core description", provider: core });
    expect(schema.isDeferred).toBe(true);
    expect(schema.description).toContain("Core description from another hook");
    expect(schema.description).toContain(hint);
  }
});

test("Agent and Task hints carry every gate-required dispatch marker and doc pointer", async ($, on) => {
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: false }));
  const results: Record<string, string> = {};
  for (const tool of ["Agent", "Task"]) {
    const schema = await $.tool.describe({ tool, description: "Core description", provider: core });
    expect(schema.isDeferred).toBe(true);
    expect(schema.description.startsWith("Core description\n\n")).toBe(true);
    const hint = schema.description.slice("Core description\n\n".length);
    results[tool] = hint;

    // model-lever.mjs & force-haiku-subagents.mjs
    expect(hint).toContain("model: haiku");
    expect(hint).toContain("haiku, sonnet or opus");
    // model-lever.mjs & lib/task-ladder.mjs
    expect(hint).toContain("TASK: <id>");
    // purpose-pin-gate.mjs
    expect(hint).toContain("PURPOSE: this artifact exists to <one-line purpose>; status: real|throwaway|oracle");
    expect(hint).toContain("no trailing period");
    // gh-notice-gate.mjs
    expect(hint).toContain("GH-REQUEST: <what you need>");
    // inject-lane-contract.mjs (contract pointer + Haiku Brief/Progress pointer rule)
    expect(hint).toContain("LANE-CONTRACT.md");
    expect(hint).toContain("Progress: ~/conductor3/state/progress/<task-id>.md");
    expect(hint).toContain("Brief: ~/conductor3/state/briefs/<task-id>.md");
    // headless-fanout-gate.mjs (machinery paths -> headless agy/codex + WORKER-KIND override shape)
    expect(hint).toContain("~/.claude");
    expect(hint).toContain("~/scripts");
    expect(hint).toContain("conductor3");
    expect(hint).toContain("agy or codex");
    expect(hint).toContain("WORKER-KIND: haiku because <reason>");
    expect(hint).toContain("WORKER-KIND: <haiku|sonnet|opus> because <reason>");
    // Doc pointers for anything longer than a line, with no drive-letter profile paths
    expect(hint).toContain("~/.claude/docs/hook-usage-brief.md");
    expect(hint).toContain("~/.claude/docs/worker-roster.md");
    expect(hint).not.toMatch(/[A-Za-z]:[\\/]/);
  }
  expect(results.Agent).toBe(results.Task);
});

test("hints are appended once even when already present or followed by another hook", async ($, on) => {
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: false }));
  for (const tool of ["Agent", "Task", "SendMessage"]) {
    const first = await $.tool.describe({ tool, description: "Core description", provider: core });
    const hint = first.description.slice("Core description\n\n".length);
    expect(hint.length).toBeGreaterThan(0);

    const second = await $.tool.describe({ tool, description: first.description, provider: core });
    expect(second.description).toBe(first.description);
    expect(second.description.indexOf(hint)).toBe(second.description.lastIndexOf(hint));

    const wrapped = first.description + "\n\nTrailing note from later hook";
    const third = await $.tool.describe({ tool, description: wrapped, provider: core });
    expect(third.description).toBe(wrapped);
    expect(third.description.indexOf(hint)).toBe(third.description.lastIndexOf(hint));
  }
});

test("unrelated and non-core tools retain their text and placement", async ($, on) => {
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: false }));
  for (const input of [
    { tool: "Read", provider: core },
    { tool: "Bash", provider: core },
    { tool: "Agent", provider: { plugin: "fixture", tier: "user" } as const },
    { tool: "Agent", provider: { plugin: "engine", tier: "plugin" } as const },
    { tool: "Task", provider: { plugin: "other", tier: "core" } as const },
    { tool: "SendMessage", provider: { plugin: "fixture", tier: "user" } as const },
  ]) {
    const schema = await $.tool.describe({ ...input, description: "Original" });
    expect(schema).toEqual({ description: "Original", isDeferred: false });
  }
});

test("clear context adds exactly one invariant and preserves upstream blocks", async ($, on) => {
  on("prompt.context", (_, event) => ({ blocks: event.blocks }));
  const base = [{ name: "fixture", text: "Existing context" }];
  const first = await $.prompt.context({ blocks: base });
  expect(first.blocks).toEqual([...base, { name: "claim-binding", text: evidence }]);
  expect((await $.prompt.context({ blocks: first.blocks })).blocks).toEqual(first.blocks);
  expect((await $.prompt.context({ blocks: base })).blocks).toEqual(first.blocks);
});

test("prompt context does not repeat the invariant when it is already present", async ($, on) => {
  on("prompt.context", (_, event) => ({ blocks: event.blocks }));
  const withEvidence = [{ name: "claim-binding", text: evidence }];
  expect((await $.prompt.context({ blocks: withEvidence })).blocks).toEqual(withEvidence);
});

// Direct drive of register.js: the engine never hands a hook a malformed base or event,
// so malformed inputs are fed straight into the registered handlers.
type Handler = { name: string; match?: { tool: string }; fn: (...args: any[]) => Promise<any> };

function captureHandlers(): Handler[] {
  const handlers: Handler[] = [];
  register((name: string, matchOrFn: any, maybeFn?: any) => {
    if (typeof matchOrFn === "function") handlers.push({ name, fn: matchOrFn });
    else handlers.push({ name, match: matchOrFn, fn: maybeFn });
  });
  return handlers;
}

function describeHandler(handlers: Handler[], tool: string) {
  const found = handlers.find(h => h.name === "tool.describe" && h.match?.tool === tool);
  if (!found) throw new Error(`no tool.describe handler for ${tool}`);
  return found.fn;
}

function contextHandler(handlers: Handler[]) {
  const found = handlers.find(h => h.name === "prompt.context");
  if (!found) throw new Error("no prompt.context handler");
  return found.fn;
}

test("a tool.describe event without provider returns the base unchanged", async () => {
  const describe = describeHandler(captureHandlers(), "Agent");
  const base = { description: "Original", isDeferred: false };
  expect(await describe({}, { tool: "Agent", description: "Original" }, async () => base)).toBe(base);
});

test("a tool.describe base without description returns the base unchanged", async () => {
  const describe = describeHandler(captureHandlers(), "Agent");
  const base = { isDeferred: false };
  expect(await describe({}, { tool: "Agent", provider: { plugin: "engine", tier: "core" } }, async () => base)).toBe(base);
});

test("a prompt.context base without blocks returns the base unchanged", async () => {
  const context = contextHandler(captureHandlers());
  const base = { sentinel: true };
  expect(await context({}, { blocks: [] }, async () => base)).toBe(base);
});

test("prompt context does not append the invariant again when next already carries it", async () => {
  const context = contextHandler(captureHandlers());
  const base = { blocks: [{ name: "claim-binding", text: evidence }] };
  expect(await context({}, { blocks: base.blocks }, async () => base)).toBe(base);
});
