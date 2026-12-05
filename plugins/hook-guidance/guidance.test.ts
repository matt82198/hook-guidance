import { expect, test } from "claude-code/testing";
import {
  DEFERRED_HINTS,
  EAGER_HINTS,
  EVIDENCE_INVARIANT,
  register,
} from "./hooks/register.js";

const core = { plugin: "engine", tier: "core" } as const;

test("deferred dispatch built-ins carry hints and request deferred ToolSearch placement", async ($, on) => {
  on("tool.describe", (_, event) => ({
    description: event.description + " from another hook",
    isDeferred: false,
  }));

  for (const [tool, marker] of [
    ["Agent", "PURPOSE:"],
    ["Task", "TASK: <id>"],
    ["SendMessage", "undrained prior message"],
  ] as const) {
    const schema = await $.tool.describe({
      tool,
      description: "Core description",
      provider: core,
    });
    expect(schema.isDeferred).toBe(true);
    expect(schema.description).toContain("Core description from another hook");
    expect(schema.description).toContain(marker);
  }
});

test("Agent and Task share identical dispatch discipline with zero hardcoded local paths", async ($, on) => {
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: false }));
  const rendered: Record<string, string> = {};

  for (const tool of ["Agent", "Task"]) {
    const schema = await $.tool.describe({
      tool,
      description: "Core description",
      provider: core,
    });
    expect(schema.isDeferred).toBe(true);
    expect(schema.description.startsWith("Core description\n\n")).toBe(true);
    const hint = schema.description.slice("Core description\n\n".length);
    rendered[tool] = hint;
    expect(hint).toContain("model: haiku");
    expect(hint).toContain("TASK: <id>");
    expect(hint).toContain("PURPOSE:");
    expect(hint).not.toMatch(/[A-Za-z]:[\\/]/);
  }

  expect(rendered.Agent).toBe(rendered.Task);
});

test("eager file-safety built-ins carry Read-before-Edit/Write hints without deferring", async ($, on) => {
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: false }));

  const editSchema = await $.tool.describe({
    tool: "Edit",
    description: "Core Edit description",
    provider: core,
  });
  expect(editSchema.isDeferred).toBe(false);
  expect(editSchema.description).toContain("Shell or grep output (cat, sed, head, tail, grep, git diff)");

  const writeSchema = await $.tool.describe({
    tool: "Write",
    description: "Core Write description",
    provider: core,
  });
  expect(writeSchema.isDeferred).toBe(false);
  expect(writeSchema.description).toContain("To overwrite an existing file, call Read");
});

test("all hints are appended idempotently even across chained hooks", async ($, on) => {
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: false }));

  for (const tool of [...Object.keys(DEFERRED_HINTS), ...Object.keys(EAGER_HINTS)]) {
    const first = await $.tool.describe({
      tool,
      description: "Core description",
      provider: core,
    });
    const hint = first.description.slice("Core description\n\n".length);
    expect(hint.length).toBeGreaterThan(0);

    const second = await $.tool.describe({
      tool,
      description: first.description,
      provider: core,
    });
    expect(second.description).toBe(first.description);
    expect(second.description.indexOf(hint)).toBe(second.description.lastIndexOf(hint));

    const wrapped = first.description + "\n\nTrailing note from later hook";
    const third = await $.tool.describe({
      tool,
      description: wrapped,
      provider: core,
    });
    expect(third.description).toBe(wrapped);
    expect(third.description.indexOf(hint)).toBe(third.description.lastIndexOf(hint));
  }
});

test("unrelated tools and non-core providers remain completely untouched", async ($, on) => {
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: false }));

  for (const input of [
    { tool: "Read", provider: core },
    { tool: "Bash", provider: core },
    { tool: "Agent", provider: { plugin: "fixture", tier: "user" } as const },
    { tool: "Agent", provider: { plugin: "engine", tier: "plugin" } as const },
    { tool: "Edit", provider: { plugin: "fixture", tier: "user" } as const },
    { tool: "Task", provider: { plugin: "other", tier: "core" } as const },
    { tool: "SendMessage", provider: { plugin: "fixture", tier: "user" } as const },
  ]) {
    const schema = await $.tool.describe({ ...input, description: "Original" });
    expect(schema).toEqual({ description: "Original", isDeferred: false });
  }
});

test("prompt.context appends claim-binding invariant once and preserves upstream blocks", async ($, on) => {
  on("prompt.context", (_, event) => ({ blocks: event.blocks }));
  const base = [{ name: "fixture", text: "Existing context" }];
  const first = await $.prompt.context({ blocks: base });
  expect(first.blocks).toEqual([...base, EVIDENCE_INVARIANT]);
  expect((await $.prompt.context({ blocks: first.blocks })).blocks).toEqual(first.blocks);
  expect((await $.prompt.context({ blocks: base })).blocks).toEqual(first.blocks);
});

test("prompt.context skips injection when claim-binding invariant already exists", async ($, on) => {
  on("prompt.context", (_, event) => ({ blocks: event.blocks }));
  const existing = [EVIDENCE_INVARIANT];
  expect((await $.prompt.context({ blocks: existing })).blocks).toEqual(existing);
});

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
  const found = handlers.find((h) => h.name === "tool.describe" && h.match?.tool === tool);
  if (!found) throw new Error(`no tool.describe handler for ${tool}`);
  return found.fn;
}

function contextHandler(handlers: Handler[]) {
  const found = handlers.find((h) => h.name === "prompt.context");
  if (!found) throw new Error("no prompt.context handler");
  return found.fn;
}

test("malformed or partial events fail safe without throwing", async () => {
  const handlers = captureHandlers();
  const describeAgent = describeHandler(handlers, "Agent");
  const describeEdit = describeHandler(handlers, "Edit");
  const context = contextHandler(handlers);

  const rawBase = { description: "Original", isDeferred: false };
  expect(await describeAgent({}, { tool: "Agent", description: "Original" }, async () => rawBase)).toBe(rawBase);

  const noDesc = { isDeferred: false };
  expect(await describeEdit({}, { tool: "Edit", provider: core }, async () => noDesc)).toBe(noDesc);

  const noBlocks = { sentinel: true };
  expect(await context({}, { blocks: [] }, async () => noBlocks)).toBe(noBlocks);

  const dupBlocks = { blocks: [EVIDENCE_INVARIANT] };
  expect(await context({}, { blocks: dupBlocks.blocks }, async () => dupBlocks)).toBe(dupBlocks);
});
