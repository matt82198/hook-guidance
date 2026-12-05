import { expect, test } from "claude-code/testing";
import * as mapsPlugin from "./hooks/register.js";

const {
  CAPABILITIES,
  DEFAULT_MAP_CANDIDATES,
  discoverMaps,
  formatMapsHint,
  register,
} = mapsPlugin as typeof import("./hooks/register.js") & {
  CAPABILITIES?: readonly string[];
  DEFAULT_MAP_CANDIDATES?: readonly string[];
  discoverMaps?: ($: any) => Promise<any[]>;
  formatMapsHint?: (maps: any[]) => string;
};

const core = { plugin: "engine", tier: "core" } as const;
const normMockPath = (p: string) =>
  String(p ?? "")
    .replace(/\\/g, "/")
    .replace(/^[A-Za-z]:(?=\/(?:work|repo)(?:\/|$))/, "");

test("CAPABILITIES and DEFAULT_MAP_CANDIDATES expose frozen contract", () => {
  expect(Array.isArray(CAPABILITIES)).toBe(true);
  expect(Object.isFrozen(CAPABILITIES)).toBe(true);
  expect(CAPABILITIES).toEqual(["maps", "map-pointers"]);

  expect(Array.isArray(DEFAULT_MAP_CANDIDATES)).toBe(true);
  expect(Object.isFrozen(DEFAULT_MAP_CANDIDATES)).toBe(true);
  expect(DEFAULT_MAP_CANDIDATES).toEqual([
    "CLAUDE.md",
    "AGENTS.md",
    "docs/PROJECTS.md",
    "docs/SYSTEM-MAP.md",
    "docs/MACHINERY-MAP.md",
    "docs/ARCHITECTURE.md",
    "docs/MAP.md",
    "MAP.md",
  ]);
});

test("dynamically discovers existing maps in cwd and extracts top ## headings on Agent and Task", async ($, on) => {
  const files: Record<string, string> = {
    "/work/app/CLAUDE.md": [
      "# Project",
      "## Domain map",
      "```md",
      "## Ignored inside code block",
      "```",
      "## Build & Test",
    ].join("\n"),
    "/work/app/docs/SYSTEM-MAP.md": [
      "# System Map",
      "## Services",
      "## Data Flow",
      "## Queues",
    ].join("\n"),
  };

  on("session.cwd" as any, () => ({ value: "/work/app" }));
  on("fs.stat" as any, (_, e: any) => {
    const key = normMockPath(e.path);
    return Object.prototype.hasOwnProperty.call(files, key)
      ? { value: { kind: "file", size: files[key].length } }
      : { value: undefined };
  });
  on("fs.read" as any, (_, e: any) => {
    const key = normMockPath(e.path);
    return Object.prototype.hasOwnProperty.call(files, key)
      ? { value: files[key] }
      : { deny: `ENOENT: ${e.path}` };
  });
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: false }));

  for (const tool of ["Agent", "Task"]) {
    const schema = await $.tool.describe({
      tool,
      description: `Core ${tool}`,
      provider: core,
    });
    expect(schema.isDeferred).toBe(true);
    expect(schema.description).toContain("Maps (read headings, never whole maps):");
    expect(schema.description).toContain("CLAUDE.md (## Domain map, ## Build & Test)");
    expect(schema.description).toContain("docs/SYSTEM-MAP.md (## Services, ## Data Flow, ## Queues)");
    expect(schema.description).not.toContain("Ignored inside code block");
    expect(schema.description).not.toContain("AGENTS.md");
  }
});

test("supports optional .claude/maps.json and degrades gracefully when $.fs.read fails or is unavailable", async ($, on) => {
  const existing = new Set([
    "/work/custom/.claude/maps.json",
    "/work/custom/docs/API-MAP.md",
    "/work/custom/AGENTS.md",
  ]);

  on("session.cwd" as any, () => ({ value: "/work/custom" }));
  on("fs.stat" as any, (_, e: any) =>
    existing.has(normMockPath(e.path)) ? { value: { kind: "file", size: 64 } } : { value: undefined },
  );
  on("fs.read" as any, (_, e: any) => {
    if (normMockPath(e.path) === "/work/custom/.claude/maps.json") {
      return { value: JSON.stringify({ maps: ["docs/API-MAP.md", "../escape.md", "docs/MISSING.md"] }) };
    }
    return { deny: "EACCES: read disabled" };
  });
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: false }));

  const schema = await $.tool.describe({
    tool: "Agent",
    description: "Core Agent",
    provider: core,
  });
  expect(schema.isDeferred).toBe(true);
  expect(schema.description).toContain("docs/API-MAP.md");
  expect(schema.description).toContain("AGENTS.md");
  expect(schema.description).not.toContain("escape.md");
  expect(schema.description).not.toContain("MISSING.md");

  const fakeDollar = {
    session: { cwd: async () => "C:\\repo\\proj" },
    fs: {
      stat: async (p: string) =>
        p === "C:/repo/proj/MAP.md" ? { kind: "file", size: 20 } : undefined,
    },
  };
  const discovered = await discoverMaps!(fakeDollar);
  expect(discovered).toEqual([{ path: "MAP.md", fullPath: "C:/repo/proj/MAP.md", headings: [] }]);
  expect(formatMapsHint!(discovered)).toBe("Maps (read headings, never whole maps): MAP.md.");
});

test("emits crisp fallback hint when no maps exist in cwd", async ($, on) => {
  on("session.cwd" as any, () => ({ value: "/work/empty" }));
  on("fs.stat" as any, () => ({ value: undefined }));
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: false }));

  const schema = await $.tool.describe({
    tool: "Agent",
    description: "Core Agent",
    provider: core,
  });
  expect(schema.isDeferred).toBe(true);
  expect(schema.description).toContain("Maps (read headings, never whole maps):");
  expect(schema.description).toContain("CLAUDE.md ## Domain map");
  expect(schema.description).toContain("AGENTS.md");
  expect(schema.description).toContain("docs/ARCHITECTURE.md");
  expect(schema.description).toContain("docs/SYSTEM-MAP.md");
});

test("composes cleanly alongside upstream tool.describe hooks without overwriting them", async ($, on) => {
  const upstreamDispatch =
    "State the subagent model explicitly on every dispatch.\nTASK: <id>; PURPOSE: <one-line deliverable>";
  on("session.cwd" as any, () => ({ value: "/work/repo" }));
  on("fs.stat" as any, (_, e: any) =>
    normMockPath(e.path) === "/work/repo/AGENTS.md" ? { value: { kind: "file", size: 32 } } : { value: undefined },
  );
  on("fs.read" as any, (_, e: any) =>
    normMockPath(e.path) === "/work/repo/AGENTS.md" ? { value: "## Domain map\n## Rules\n" } : { deny: "ENOENT" },
  );
  on("tool.describe", (_, event) => ({
    description: `${event.description}\n\n${upstreamDispatch}`,
    isDeferred: true,
  }));

  const schema = await $.tool.describe({
    tool: "Agent",
    description: "Core Agent",
    provider: core,
  });
  expect(schema.isDeferred).toBe(true);
  expect(schema.description).toContain("Core Agent");
  expect(schema.description).toContain(upstreamDispatch);
  expect(schema.description).toContain("Maps (read headings, never whole maps): AGENTS.md (## Domain map, ## Rules).");
});

test("appends map hint idempotently even across trailing hooks", async ($, on) => {
  on("session.cwd" as any, () => ({ value: "/work/repo" }));
  on("fs.stat" as any, (_, e: any) =>
    normMockPath(e.path) === "/work/repo/CLAUDE.md" ? { value: { kind: "file", size: 20 } } : { value: undefined },
  );
  on("fs.read" as any, () => ({ value: "## Overview\n" }));
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: false }));

  for (const tool of ["Agent", "Task"]) {
    const first = await $.tool.describe({ tool, description: "Core", provider: core });
    const marker = "Maps (read headings, never whole maps):";
    expect(first.description.indexOf(marker)).toBe(first.description.lastIndexOf(marker));

    const second = await $.tool.describe({ tool, description: first.description, provider: core });
    expect(second.description).toBe(first.description);

    const wrapped = first.description + "\n\nTrailing downstream text";
    const third = await $.tool.describe({ tool, description: wrapped, provider: core });
    expect(third.description).toBe(wrapped);
    expect(third.description.indexOf(marker)).toBe(third.description.lastIndexOf(marker));
  }
});

test("ignores unrelated tools and non-core providers", async ($, on) => {
  on("session.cwd" as any, () => ({ value: "/work/repo" }));
  on("fs.stat" as any, () => ({ value: { kind: "file", size: 20 } }));
  on("tool.describe", (_, event) => ({ description: event.description, isDeferred: false }));

  for (const input of [
    { tool: "Read", provider: core },
    { tool: "Bash", provider: core },
    { tool: "SendMessage", provider: core },
    { tool: "Edit", provider: core },
    { tool: "Agent", provider: { plugin: "fixture", tier: "user" } as const },
    { tool: "Agent", provider: { plugin: "engine", tier: "plugin" } as const },
    { tool: "Task", provider: { plugin: "other", tier: "core" } as const },
  ]) {
    const schema = await $.tool.describe({ ...input, description: "Original" });
    expect(schema).toEqual({ description: "Original", isDeferred: false });
  }
});

test("malformed inputs and failing $ hooks fail safe without throwing", async () => {
  const handlers: { name: string; match?: { tool: string }; fn: (...args: any[]) => Promise<any> }[] = [];
  register((name: string, matchOrFn: any, maybeFn?: any) => {
    if (typeof matchOrFn === "function") handlers.push({ name, fn: matchOrFn });
    else handlers.push({ name, match: matchOrFn, fn: maybeFn });
  });
  const describeAgent = handlers.find((h) => h.name === "tool.describe" && h.match?.tool === "Agent")?.fn;
  expect(typeof describeAgent).toBe("function");

  const rawBase = { description: "Original", isDeferred: false };
  expect(await describeAgent!({}, { tool: "Agent", description: "Original" }, async () => rawBase)).toBe(rawBase);

  const noDesc = { isDeferred: false };
  expect(await describeAgent!({}, { tool: "Agent", provider: core }, async () => noDesc)).toBe(noDesc);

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
      read: async () => {
        throw new Error("read boom");
      },
    },
  };
  const fallbackRes = await describeAgent!(
    brokenDollar,
    { tool: "Agent", description: "Core", provider: core },
    async () => ({ description: "Core", isDeferred: false }),
  );
  expect(fallbackRes.isDeferred).toBe(true);
  expect(fallbackRes.description).toContain("CLAUDE.md ## Domain map");
});
