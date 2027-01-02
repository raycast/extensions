import { describe, expect, it } from "vitest";
import { collectPluginActions, type PluginInfo } from "../src/lib/plugins";

function plugin(overrides: Partial<PluginInfo> = {}): PluginInfo {
  return {
    plugin_id: "example.plugin",
    name: "Example",
    version: "1.0.0",
    manifest_path: "/tmp/plugin/herdr-plugin.toml",
    plugin_root: "/tmp/plugin",
    enabled: true,
    ...overrides,
  };
}

describe("collectPluginActions", () => {
  it("normalizes actions from plugin list, which uses id rather than action_id", () => {
    const actions = collectPluginActions([
      {
        ...plugin(),
        actions: [
          {
            id: "open",
            title: "Open",
            command: ["open"],
            contexts: ["workspace"],
          },
        ],
      },
    ]);

    expect(actions).toEqual([
      {
        id: "open",
        plugin_id: "example.plugin",
        action_id: "open",
        title: "Open",
        command: ["open"],
        contexts: ["workspace"],
      },
    ]);
  });

  it("preserves explicit action_id and plugin_id when already present", () => {
    const actions = collectPluginActions([
      {
        ...plugin({ plugin_id: "local.plugin" }),
        actions: [
          {
            action_id: "run",
            plugin_id: "remote.plugin",
            title: "Run",
            command: [],
          },
        ],
      },
    ]);

    expect(actions[0]).toMatchObject({ plugin_id: "remote.plugin", action_id: "run" });
  });

  it("skips malformed actions without an id", () => {
    const actions = collectPluginActions([
      {
        ...plugin(),
        actions: [{ title: "Missing ID", command: [] }],
      },
    ]);

    expect(actions).toEqual([]);
  });
});
