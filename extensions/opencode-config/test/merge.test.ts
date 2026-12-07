import { describe, expect, it } from "vitest";
import { mergeLayers, sourcesOf, winningLayer } from "../src/lib/merge";

describe("mergeLayers", () => {
  const result = mergeLayers([
    {
      id: "global",
      data: {
        $schema: "x",
        model: "a/one",
        compaction: { auto: true, buffer: "15%" },
        plugins: ["p1"],
        mcp: { servers: { s: { type: "local", command: ["a"], disabled: true } } },
        agents: { build: { permissions: [{ action: "*", resource: "*", effect: "allow" }] } },
      },
    },
    {
      id: "project",
      data: {
        model: "b/two",
        compaction: { auto: false },
        plugins: ["p2"],
        mcp: { servers: { s: { type: "remote", url: "https://s" } } },
        agents: { build: { permissions: [{ action: "shell", resource: "*", effect: "ask" }] } },
      },
    },
  ]);

  it("lets later layers win for scalars and deep-merges objects", () => {
    expect(result.value.model).toBe("b/two");
    expect(result.value.compaction).toEqual({ auto: false, buffer: "15%" });
    expect(result.value.$schema).toBeUndefined();
  });

  it("combines list-like settings", () => {
    expect(result.value.plugins).toEqual(["p1", "p2"]);
    expect((result.value.agents as { build: { permissions: unknown[] } }).build.permissions).toHaveLength(2);
  });

  it("replaces MCP servers with the same name wholesale", () => {
    expect((result.value.mcp as { servers: unknown }).servers).toEqual({ s: { type: "remote", url: "https://s" } });
    expect(sourcesOf(result, ["mcp", "servers", "s", "disabled"])).toEqual([]);
  });

  it("tracks where values come from", () => {
    expect(sourcesOf(result, ["model"])).toEqual(["project"]);
    expect(winningLayer(result, ["compaction", "buffer"])).toBe("global");
    expect(winningLayer(result, ["compaction", "auto"])).toBe("project");
    expect(sourcesOf(result, ["plugins"])).toEqual(["global", "project"]);
    expect(sourcesOf(result, ["compaction"])).toEqual(["global", "project"]);
  });
});

describe("cached merge results", () => {
  it("still answer where a value comes from after a JSON round-trip", () => {
    // useCachedPromise stores results as JSON, so a Map would come back as an empty object.
    const result = mergeLayers([
      { id: "global", data: { model: "a/b" } },
      { id: "project", data: { model: "c/d" } },
    ]);
    const restored = JSON.parse(JSON.stringify(result));
    expect(winningLayer(restored, ["model"])).toBe("project");
    expect(sourcesOf(restored, ["constructor"])).toEqual([]);
  });
});
