import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { LaunchType, type LaunchProps } from "@raycast/api";
import type { ReactTestInstance } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { Action, ActionPanel, defaultPreferences, Detail, List, mocks } from "../test/raycast-api";
import { useCachedPromiseFixtures } from "../test/raycast-utils";
import { flush, render } from "../test/render";
import Command from "./installed-tools";
import { listConfigFiles, parseConfigFiles } from "./mise/config";
import * as exec from "./mise/exec";
import * as version from "./mise/version";
import { listInstalled, parseInstalled } from "./mise/installed";
import { listRemote, parseRemote } from "./mise/remote";
import configFixture from "./mise/fixtures/config-ls.json";
import lsFixture from "./mise/fixtures/ls.json";
import lsRemoteFixture from "./mise/fixtures/ls-remote.json";

const launch: LaunchProps = { arguments: {}, launchType: LaunchType.UserInitiated };

function titles(node: ReactTestInstance) {
  return node.findAllByType(List.Item).map((n) => n.props.title as string);
}

describe("Installed Tools", () => {
  function setup() {
    useCachedPromiseFixtures.set(listInstalled, parseInstalled(lsFixture));
    useCachedPromiseFixtures.set(listConfigFiles, parseConfigFiles(configFixture));
    useCachedPromiseFixtures.set(listRemote, parseRemote(lsRemoteFixture));
  }

  it("splits tools into Active and Inactive by whether any version is active", async () => {
    setup();
    const { root } = await render(<Command {...launch} />);
    const [active, inactive] = root.findAllByType(List.Section);

    expect(active.props).toMatchObject({ title: "Active", subtitle: "3" });
    expect(titles(active)).toEqual(["node", "npm:wrangler", "rust"]);
    expect(active.findAllByType(List.Item)[0].props).toMatchObject({
      subtitle: "lts → 24.21.0",
      accessories: [{ text: "8 versions" }, { tag: "tools.toml" }],
    });
    expect(inactive.props).toMatchObject({ title: "Inactive", subtitle: "1" });
    expect(titles(inactive)).toEqual(["jq"]);
  });

  it("hides the Inactive section when the showInactive preference is off", async () => {
    setup();
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, showInactive: false });
    const { root } = await render(<Command {...launch} />);
    expect(root.findAllByType(List.Section).map((n) => n.props.title)).toEqual(["Active"]);
    expect(titles(root)).toEqual(["node", "npm:wrangler", "rust"]);
  });

  it("bumps the active request without upgrading older retained installs", async () => {
    setup();
    mocks.getPreferenceValues.mockReturnValue({
      ...defaultPreferences,
      upgradeBump: true,
      includeInactive: true,
      jobs: "4",
    });
    const runMise = vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    const { root } = await render(<Command {...launch} />);
    const node = root.findAllByType(List.Item).find((n) => n.props.title === "node");
    const panel = await render(node?.props.actions);
    const action = panel.root.findAllByType(Action).find((n) => n.props.title === "Upgrade");
    await flush(() => action?.props.onAction());
    expect(runMise).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/bin/sh" }),
      ["upgrade", "--bump", "-j", "4", "node"],
      expect.anything(),
    );
  });

  it.each([
    { version: "2026.12.21", missing: undefined, args: ["upgrade", "--inactive", "jq"] },
    { version: "2026.12.21", missing: true, args: ["upgrade", "--global", "jq"] },
    { version: undefined, missing: undefined, args: ["upgrade", "jq"] },
  ])(
    "upgrades an inactive row with Include inactive tools off (mise $version, configured but missing $missing)",
    async ({ version: running, missing, args }) => {
      setup();
      useCachedPromiseFixtures.set(
        listInstalled,
        parseInstalled(lsFixture).map((tool) => ({ ...tool, missing })),
      );
      vi.spyOn(version, "readVersion").mockResolvedValue(running ? { version: running } : undefined);
      const runMise = vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "", stderr: "" });
      vi.spyOn(exec, "miseJson").mockResolvedValue([]);
      const { root } = await render(<Command {...launch} />);
      const jq = root.findAllByType(List.Item).find((n) => n.props.title === "jq");
      const panel = await render(jq?.props.actions);
      const action = panel.root.findAllByType(Action).find((n) => n.props.title === "Upgrade");
      await flush(() => action?.props.onAction());
      expect(runMise).toHaveBeenCalledWith(expect.objectContaining({ path: "/bin/sh" }), args, expect.anything());
    },
  );

  it("uninstalls a configured version through unuse on its config file when the preference is on", async () => {
    setup();
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, uninstallRemovesConfig: true });
    mocks.confirmAlert.mockResolvedValue(true);
    const runMise = vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    const { root } = await render(<Command {...launch} />);
    const node = root.findAllByType(List.Item).find((n) => n.props.title === "node");
    const panel = await render(node?.props.actions);
    const submenu = panel.root.findAllByType(ActionPanel.Submenu).find((n) => n.props.title === "Uninstall Version…");
    const versions = submenu?.findAllByType(Action) ?? [];
    expect(versions.map((n) => n.props.title)).toContain("24.21.0");

    await flush(() => versions.find((n) => n.props.title === "24.21.0")?.props.onAction());
    expect(mocks.confirmAlert).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: "Uninstall node@24.21.0?", message: "Also removes node from tools.toml" }),
    );
    expect(runMise).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: "/bin/sh" }),
      ["unuse", "--path", "/Users/me/.config/mise/conf.d/tools.toml", "node@lts"],
      expect.anything(),
    );

    await flush(() => versions.find((n) => n.props.title === "22.21.0")?.props.onAction());
    expect(runMise).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: "/bin/sh" }),
      ["uninstall", "node@22.21.0"],
      expect.anything(),
    );
  });

  it("pushes a version picker listing remote versions newest first with installed ones marked", async () => {
    setup();
    const { root } = await render(<Command {...launch} />);
    const jq = root.findAllByType(List.Item).find((n) => n.props.title === "jq");
    const panel = await render(jq?.props.actions);
    const push = panel.root.findAllByType(Action.Push).find((n) => n.props.title === "Set Global Version…");

    const picker = await render(push?.props.target);
    expect(picker.root.findByType(List).props.navigationTitle).toBe("Set Global Version — jq");
    const items = picker.root.findAllByType(List.Item);
    expect(items.map((n) => n.props.title)).toEqual([
      "1.8.2",
      "1.8.1",
      "1.8.0",
      "1.7.1",
      "1.7",
      "1.6",
      "1.5",
      "1.4",
      "1.3",
    ]);
    expect(items.map((n) => n.props.icon)).toEqual([
      "CheckCircle",
      "CheckCircle",
      "Circle",
      "Circle",
      "Circle",
      "Circle",
      "Circle",
      "Circle",
      "Circle",
    ]);
    expect(items[0].props.accessories).toEqual([{ text: "2026-06-20" }]);
  });

  it("waits for config checks before showing the empty list", async () => {
    setup();
    vi.spyOn(version, "readVersion").mockResolvedValue({ version: "2026.12.5" });
    useCachedPromiseFixtures.set(listInstalled, []);
    useCachedPromiseFixtures.pending(listConfigFiles);
    const { root } = await render(<Command {...launch} />);
    expect(root.findByType(List).props.isLoading).toBe(true);
    expect(root.findAllByType(List.EmptyView)).toEqual([]);
  });

  it("keeps the error and Retry visible when mise ls fails even if a config needs migration", async () => {
    setup();
    vi.spyOn(version, "readVersion").mockResolvedValue({ version: "2026.12.5" });
    useCachedPromiseFixtures.set(listConfigFiles, [{ path: "/c.toml", tools: ["ubi:BurntSushi/ripgrep"] }]);
    useCachedPromiseFixtures.fail(listInstalled, new Error("boom"));
    const { root } = await render(<Command {...launch} />);

    const empty = root.findByType(List.EmptyView);
    expect(empty.props).toMatchObject({ title: "Couldn't load from mise", description: "boom" });
    expect(root.findAllByType(List.Item)).toEqual([]);

    const panel = await render(empty.props.actions);
    await flush(() =>
      panel.root
        .findAllByType(Action)
        .find((n) => n.props.title === "Retry")
        ?.props.onAction(),
    );
    expect(useCachedPromiseFixtures.revalidateOf(listInstalled)).toHaveBeenCalledTimes(1);
  });

  it("says which config form mise 2026.12 removed, with the file, the docs, Retry and Copy Error", async () => {
    setup();
    const stderr = readFileSync(join(__dirname, "mise/fixtures/config-env-values-stderr.txt"), "utf8");
    useCachedPromiseFixtures.fail(listInstalled, new exec.MiseExitError(["ls"], 1, stderr));
    const { root } = await render(<Command {...launch} />);

    const empty = root.findByType(List.EmptyView);
    expect(empty.props).toMatchObject({
      title: "mise config uses removed syntax",
      description:
        "mise 2026.12.0 removed syntax this config still uses, so mise can't read it. ~/.config/mise/config.toml: replace _.file = { values = […] } with _.file = { path = […] }",
    });
    const panel = await render(empty.props.actions);
    expect(panel.root.findByType(Action.Open).props).toMatchObject({
      title: "Open Config File",
      target: join(homedir(), ".config/mise/config.toml"),
    });
    expect(panel.root.findByType(Action.OpenInBrowser).props.url).toBe(
      "https://mise.jdx.dev/environments/#deprecated-syntax",
    );
    expect(panel.root.findAllByType(Action).map((n) => n.props.title)).toContain("Retry");
    expect(panel.root.findByType(Action.CopyToClipboard).props.title).toBe("Copy Error");
  });

  it("shows the error in the version picker with a Retry that refetches when ls-remote fails", async () => {
    setup();
    useCachedPromiseFixtures.fail(listRemote, new Error("boom"));
    const { root } = await render(<Command {...launch} />);
    const jq = root.findAllByType(List.Item).find((n) => n.props.title === "jq");
    const panel = await render(jq?.props.actions);
    const push = panel.root.findAllByType(Action.Push).find((n) => n.props.title === "Set Global Version…");

    const picker = await render(push?.props.target);
    const empty = picker.root.findByType(List.EmptyView);
    expect(empty.props).toMatchObject({ title: "Couldn't load from mise", description: "boom" });
    expect(picker.root.findAllByType(List.Item)).toEqual([]);

    const actions = await render(empty.props.actions);
    await flush(() =>
      actions.root
        .findAllByType(Action)
        .find((n) => n.props.title === "Retry")
        ?.props.onAction(),
    );
    expect(useCachedPromiseFixtures.revalidateOf(listRemote)).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])(
    "offers to remove only the obsolete request when github already exists (accepted %s)",
    async (accepted) => {
      setup();
      vi.spyOn(version, "readVersion").mockResolvedValue({ version: "2026.12.5" });
      const path = "/Users/me/.config/mise/config.toml";
      useCachedPromiseFixtures.set(listConfigFiles, [{ path, tools: ["ubi:owner/tool", "github:owner/tool"] }]);
      mocks.confirmAlert.mockResolvedValue(accepted);
      const run = vi.spyOn(exec, "runMise").mockResolvedValue({
        code: 0,
        stdout: '"ubi:owner/tool" = "14"\n"github:owner/tool" = {version="15",exe="app"}',
        stderr: "",
      });
      const { root } = await render(<Command {...launch} />);
      const row = root.findAllByType(List.Item).find((n) => n.props.title === "ubi:owner/tool");
      const panel = await render(row?.props.actions);
      await flush(() => panel.root.findAllByType(Action)[0].props.onAction());
      expect(mocks.confirmAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining("github:owner/tool"),
          primaryAction: expect.objectContaining({ title: "Remove Old Request" }),
        }),
      );
      expect(run.mock.calls.map((call) => call[1]).filter((args) => args[0] !== "config")).toEqual(
        accepted ? [["unuse", "--no-prune", "--path", path, "ubi:owner/tool"]] : [],
      );
    },
  );

  it("stops if the github request appeared during confirmation", async () => {
    setup();
    vi.spyOn(version, "readVersion").mockResolvedValue({ version: "2026.12.5" });
    useCachedPromiseFixtures.set(listConfigFiles, [
      { path: "/Users/me/.config/mise/config.toml", tools: ["ubi:owner/tool"] },
    ]);
    mocks.confirmAlert.mockResolvedValue(true);
    const run = vi
      .spyOn(exec, "runMise")
      .mockResolvedValueOnce({ code: 0, stdout: '"ubi:owner/tool" = "14"', stderr: "" })
      .mockResolvedValueOnce({ code: 0, stdout: '"ubi:owner/tool" = "14"\n"github:owner/tool" = "15"', stderr: "" });
    const { root } = await render(<Command {...launch} />);
    const row = root.findAllByType(List.Item).find((n) => n.props.title === "ubi:owner/tool");
    const panel = await render(row?.props.actions);
    await flush(() => panel.root.findAllByType(Action)[0].props.onAction());
    expect(run.mock.calls.map((call) => call[1][0])).toEqual(["config", "config"]);
  });

  it("lists ubi: tools under Needs Attention on mise 2026.11.15+ and switches one to github: at the same version", async () => {
    setup();
    vi.spyOn(version, "readVersion").mockResolvedValue({ version: "2026.12.5" });
    useCachedPromiseFixtures.set(listConfigFiles, [
      { path: "/Users/me/.config/mise/config.toml", tools: ["jq", "ubi:BurntSushi/ripgrep"] },
    ]);
    mocks.confirmAlert.mockResolvedValue(true);
    const runMise = vi
      .spyOn(exec, "runMise")
      .mockResolvedValue({ code: 0, stdout: '"ubi:BurntSushi/ripgrep" = "14"', stderr: "" });
    const { root } = await render(<Command {...launch} />);
    const [attention] = root.findAllByType(List.Section);
    expect(attention.props).toMatchObject({ title: "Needs Attention", subtitle: "1" });
    expect(titles(attention)).toEqual(["ubi:BurntSushi/ripgrep"]);

    const panel = await render(attention.findByType(List.Item).props.actions);
    const action = panel.root
      .findAllByType(Action)
      .find((n) => n.props.title === "Switch to github:BurntSushi/ripgrep");
    expect(action?.props.style).toBe("destructive");
    await flush(() => action?.props.onAction());
    expect(mocks.confirmAlert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        primaryAction: { title: "Switch", style: "destructive" },
        message: "Installs github:BurntSushi/ripgrep@14 and removes ubi:BurntSushi/ripgrep from config.toml.",
      }),
    );
    expect(runMise.mock.calls.map((call) => call[1])).toEqual([
      ["config", "get", "--file", "/Users/me/.config/mise/config.toml", "tools"],
      ["config", "get", "--file", "/Users/me/.config/mise/config.toml", "tools"],
      ["use", "--path", "/Users/me/.config/mise/config.toml", "github:BurntSushi/ripgrep@14"],
      ["unuse", "--path", "/Users/me/.config/mise/config.toml", "ubi:BurntSushi/ripgrep"],
    ]);
  });

  it("doesn't switch a ubi: tool that sets options, and points to the migration guide", async () => {
    setup();
    vi.spyOn(version, "readVersion").mockResolvedValue({ version: "2026.12.5" });
    useCachedPromiseFixtures.set(listConfigFiles, [
      { path: "/Users/me/.config/mise/config.toml", tools: ["ubi:BurntSushi/ripgrep"] },
    ]);
    const runMise = vi
      .spyOn(exec, "runMise")
      .mockResolvedValue({ code: 0, stdout: '"ubi:BurntSushi/ripgrep" = { version = "14", exe = "rg" }', stderr: "" });
    const { root } = await render(<Command {...launch} />);
    const item = root.findAllByType(List.Item).find((n) => n.props.title === "ubi:BurntSushi/ripgrep");
    const panel = await render(item?.props.actions);
    await flush(() => panel.root.findAllByType(Action)[0].props.onAction());
    expect(mocks.showToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ style: "failure", title: "ubi:BurntSushi/ripgrep sets options" }),
    );
    expect(mocks.confirmAlert).not.toHaveBeenCalled();
    expect(runMise).toHaveBeenCalledOnce();
  });

  it("leaves ubi: tools alone on a mise that still has the backend", async () => {
    setup();
    vi.spyOn(version, "readVersion").mockResolvedValue({ version: "2026.11.14" });
    useCachedPromiseFixtures.set(listConfigFiles, [{ path: "/c.toml", tools: ["ubi:BurntSushi/ripgrep"] }]);
    const { root } = await render(<Command {...launch} />);
    expect(root.findAllByType(List.Section).map((n) => n.props.title)).toEqual(["Active", "Inactive"]);
  });

  it("renders MissingMise when the configured mise path does not exist", async () => {
    mocks.getPreferenceValues.mockReturnValue({ misePath: "/nonexistent/mise" });
    const { root } = await render(<Command {...launch} />);
    expect(root.findByType(Detail).props.markdown).toContain("curl https://mise.run");
  });
});
