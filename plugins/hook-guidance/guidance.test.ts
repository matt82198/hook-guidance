import { expect, test } from "claude-code/testing";
import * as hookGuidance from "./hooks/register.js";

const {
  DEFERRED_HINTS,
  EAGER_HINTS,
  EVIDENCE_INVARIANT,
  register,
} = hookGuidance as typeof import("./hooks/register.js") & {
  CAPABILITIES?: readonly string[];
  HARD_STOPS_HINT?: string;
};

const core = { plugin: "engine", tier: "core" } as const;
const unreadCue = "This existing target has no Read in this conversation";
const callReadCue = "Call Read on it before drafting Edit or Write.";
const normMockPath = (p: string) =>
  String(p ?? "")
    .replace(/\\/g, "/")
    .replace(/^[A-Za-z]:(?=\/(?:work|repo)(?:\/|$))/, "");

test("CAPABILITIES exports frozen 0.4.0 capability tokens", () => {
  const caps = (hookGuidance as { CAPABILITIES?: readonly string[] }).CAPABILITIES;
  expect(Array.isArray(caps)).toBe(true);
  expect(Object.isFrozen(caps)).toBe(true);
  expect(caps).toEqual([
    "dispatch-hints",
    "claim-binding",
    "unread-read-cue",
    "grants-hard-stops",
    "worker-routing",
  ]);
});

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

test("Agent and Task share identical dispatch discipline and generic worker routing with zero personal paths", async ($, on) => {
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
    expect(hint).toContain("evals/ABs");
    expect(hint).toContain("scoped implementation");
    expect(hint).toContain("interactive review");
    expect(hint).toContain("fallback tiers");
    expect(hint).toContain("docs/worker-roster.md");
    expect(hint).not.toMatch(/[A-Za-z]:[\\/]/);
    expect(hint).not.toMatch(/~\/|\bUsers\b/i);
  }

  expect(rendered.Agent).toBe(rendered.Task);
});

test("eager file-safety built-ins carry Read-before-Edit/Write hints without deferring", async ($, on) => {
  let upstreamDeferred = false;
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: upstreamDeferred }));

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

  upstreamDeferred = true;
  expect((await $.tool.describe({ tool: "Edit", description: "Core Edit description", provider: core })).isDeferred).toBe(true);
});

test("Bash and PowerShell preserve eager placement and carry generic hard-stops guardrail", async ($, on) => {
  let upstreamDeferred = false;
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: upstreamDeferred }));
  const hintsByTool: Record<string, string> = {};

  for (const tool of ["Bash", "PowerShell"]) {
    const baseDesc = `Core ${tool}`;
    const schema = await $.tool.describe({ tool, description: baseDesc, provider: core });
    expect(schema.isDeferred).toBe(false);
    expect(schema.description.startsWith(`${baseDesc}\n\n`)).toBe(true);
    const hint = schema.description.slice(`${baseDesc}\n\n`.length);
    hintsByTool[tool] = hint;
    expect(hint).toContain("STOP and confirm with the user first");
    expect(hint).toContain("npm publish");
    expect(hint).toContain("git push --force");
    expect(hint).toContain("history rewrite");
    expect(hint).toContain("production deploys");
    expect(hint).toContain("spending money");
    expect(hint).toContain("unrecoverable mass deletes");
    expect(hint).toContain("weakening/bypassing");
    expect(hint).toContain("external outreach");
    expect(hint).toContain("Enforcing hooks");
    expect(hint).not.toMatch(/[A-Za-z]:[\\/]/);
    expect(hint).not.toMatch(/~\/|\bUsers\b/i);
  }

  expect(hintsByTool.Bash).toBe(hintsByTool.PowerShell);

  upstreamDeferred = true;
  expect((await $.tool.describe({ tool: "Bash", description: "Core Bash", provider: core })).isDeferred).toBe(true);
  expect((await $.tool.describe({ tool: "PowerShell", description: "Core PowerShell", provider: core })).isDeferred).toBe(true);
});

test("all hints are appended idempotently even across chained hooks", async ($, on) => {
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: false }));

  for (const tool of ["Agent", "Task", "SendMessage", "Edit", "Write", "Bash", "PowerShell"]) {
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
    { tool: "Glob", provider: core },
    { tool: "Grep", provider: core },
    { tool: "Bash", provider: { plugin: "fixture", tier: "user" } as const },
    { tool: "PowerShell", provider: { plugin: "other", tier: "core" } as const },
    { tool: "Agent", provider: { plugin: "fixture", tier: "user" } as const },
    { tool: "Agent", provider: { plugin: "engine", tier: "plugin" } as const },
    { tool: "Edit", provider: { plugin: "fixture", tier: "user" } as const },
    { tool: "Write", provider: { plugin: "other", tier: "core" } as const },
    { tool: "Task", provider: { plugin: "other", tier: "core" } as const },
    { tool: "SendMessage", provider: { plugin: "fixture", tier: "user" } as const },
  ]) {
    const schema = await $.tool.describe({ ...input, description: "Original" });
    expect(schema).toEqual({ description: "Original", isDeferred: false });
  }
});

test("shell and grep inspection of existing unread files adds one targeted Read cue and does not repeat", async ($, on) => {
  const existing = new Set(["/work/wt/tools/CLAUDE.md", "/work/wt/queue.ini", "/work/wt/scripts/check.ps1"]);
  on("session.cwd" as any, () => ({ value: "/work/primary" }));
  on("fs.stat" as any, (_, e: any) =>
    existing.has(normMockPath(e.path)) ? { value: { kind: "file", size: 120 } } : { value: undefined },
  );
  on("tool.call", (_, e: any) => ({ result: `inspected ${e.tool}`, isError: false }));

  const call = (tool: string, id: string, args: any) =>
    ($.tool as any).call({ tool, tool_use_id: id, agentId: "worker-unread", args });

  const first = await call("Bash", "u1", { command: 'cd "/work/wt" && sed -n 10,20p tools/CLAUDE.md' });
  expect(first.result).toContain("inspected Bash");
  expect(first.result).toContain(unreadCue);
  expect(first.result).toContain("/work/wt/tools/CLAUDE.md");
  expect(first.result).toContain(callReadCue);

  expect((await call("Bash", "u2", { command: 'cd "/work/wt" && grep -n stats tools/CLAUDE.md' })).result).toBe(
    "inspected Bash",
  );

  const psRes = await call("PowerShell", "u3", { command: "Get-Content /work/wt/scripts/check.ps1" });
  expect(psRes.result).toContain(unreadCue);
  expect(psRes.result).toContain("/work/wt/scripts/check.ps1");

  const grepRes = await call("Grep", "u4", { pattern: "status=", path: "/work/wt/queue.ini" });
  expect(grepRes.result).toContain(unreadCue);
  expect(grepRes.result).toContain("/work/wt/queue.ini");
});

test("already-read targets and absent/directory targets receive zero cue bytes", async ($, on) => {
  const drive = "C";
  const segs = ["sandbox", "wt"];
  const slashRoot = [drive + ":", ...segs].join("/");
  const msysRoot = ["", drive.toLowerCase(), ...segs].join("/");
  const winRoot = [drive + ":", ...segs].join("\\");
  const slashPath = (leaf: string) => [slashRoot, leaf].join("/");
  const msysPath = (leaf: string) => [msysRoot, leaf].join("/");
  const winPath = (leaf: string) => [winRoot, leaf].join("\\");
  const subdirSuffix = ["", ...segs, "subdir"].join("/");

  const files = new Set([
    slashPath("guide.md").toLowerCase(),
    msysPath("guide.md").toLowerCase(),
    slashPath("stale.ini").toLowerCase(),
    msysPath("stale.ini").toLowerCase(),
  ]);
  on("session.cwd" as any, () => ({ value: slashRoot }));
  on("fs.stat" as any, (_, e: any) => {
    const p = normMockPath(e.path).toLowerCase();
    if (files.has(p)) return { value: { kind: "file", size: 64 } };
    return p.endsWith(subdirSuffix) ? { value: { kind: "directory", size: 0 } } : { value: undefined };
  });
  on("tool.call", (_, e: any) =>
    e.tool === "Read" && String(e.args?.file_path).endsWith("missing.md")
      ? { result: "File does not exist.", isError: true }
      : { result: "raw-output", isError: false },
  );

  const call = (tool: string, id: string, args: any) =>
    ($.tool as any).call({ tool, tool_use_id: id, agentId: "worker-states", args });
  await call("Read", "r1", { file_path: msysPath("guide.md") });
  await call("Read", "r2", { file_path: winPath("stale.ini") });
  expect((await call("Bash", "b1", { command: `sed -n 1,5p ${slashPath("guide.md")} ${slashPath("stale.ini")}` })).result).toBe(
    "raw-output",
  );
  expect((await call("Bash", "b2", { command: `ls ${slashPath("subdir")} && test -f ${slashPath("brand-new.py")}` })).result).toBe(
    "raw-output",
  );

  await call("Read", "r3", { file_path: slashPath("missing.md") });
  files.add(slashPath("missing.md").toLowerCase());
  files.add(msysPath("missing.md").toLowerCase());
  expect((await call("Bash", "b3", { command: `cat ${slashPath("missing.md")}` })).result).toContain(unreadCue);
});

test("read state is isolated per agentId and cleared when an agent spawns or session restarts", async ($, on) => {
  on("session.cwd" as any, () => ({ value: "/repo" }));
  on("fs.stat" as any, (_, e: any) =>
    normMockPath(e.path) === "/repo/target.py" ? { value: { kind: "file", size: 50 } } : { value: undefined },
  );
  on("tool.call", () => ({ result: "ok", isError: false }));
  on("agent.spawn", () => ({ model: "claude-haiku-5-5", agentId: "sub-a" }));
  on("session.start", () => ({ cwd: "/repo" }));

  await ($.tool as any).call({ tool: "Read", tool_use_id: "m1", args: { file_path: "/repo/target.py" } });
  expect((await ($.tool as any).call({ tool: "Bash", tool_use_id: "m2", args: { command: "sed -n 1,5p /repo/target.py" } })).result).toBe("ok");
  expect((await ($.tool as any).call({ tool: "Bash", tool_use_id: "s1", agentId: "sub-a", args: { command: "sed -n 1,5p /repo/target.py" } })).result).toContain(unreadCue);

  await ($.tool as any).call({ tool: "Read", tool_use_id: "s-read", agentId: "sub-a", args: { file_path: "/repo/target.py" } });
  expect((await ($.tool as any).call({ tool: "Bash", tool_use_id: "s-ok", agentId: "sub-a", args: { command: "sed -n 1,5p /repo/target.py" } })).result).toBe("ok");

  await ($.agent as any).spawn({ prompt: "TASK: next", description: "worker" });
  expect((await ($.tool as any).call({ tool: "Bash", tool_use_id: "s2", agentId: "sub-a", args: { command: "sed -n 1,5p /repo/target.py" } })).result).toContain(unreadCue);

  await ($.session as any).start({ source: "clear", cwd: "/repo" });
  expect((await ($.tool as any).call({ tool: "Bash", tool_use_id: "m3", args: { command: "sed -n 1,5p /repo/target.py" } })).result).toContain(unreadCue);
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

type Handler = { name: string; match?: { tool: any }; fn: (...args: any[]) => Promise<any> };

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

  const callHook = handlers.find((h) => h.name === "tool.call")?.fn;
  expect(typeof callHook).toBe("function");
  const errBase = { result: "command failed", isError: true };
  expect(await callHook!({}, { tool: "Bash", args: { command: "cat a.py" } }, async () => errBase)).toBe(errBase);
  const deniedBase = { deny: "blocked" };
  expect(await callHook!({}, { tool: "Bash", args: { command: "cat a.py" } }, async () => deniedBase)).toBe(deniedBase);
  const okBase = { result: "line 1", isError: false };
  const brokenDollar = {
    session: {
      cwd: async () => {
        throw new Error("no cwd");
      },
    },
    fs: {
      stat: async () => {
        throw new Error("stat boom");
      },
    },
  };
  expect(await callHook!(brokenDollar, { tool: "Bash", args: { command: "cat /tmp/a.py" } }, async () => okBase)).toEqual(okBase);
});

export { DEFERRED_HINTS, EAGER_HINTS };
