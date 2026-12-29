import { describe, expect, it, vi } from "vitest";
import { Cache, defaultPreferences, environment, mocks } from "../../test/raycast-api";
import * as exec from "../mise/exec";
import * as repairs from "../mise/upgradeRepair";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { addGlobally, prune, remove, uninstall, upgrade, upgradeAll, upgradeVulnerable } from "../mise/operations";
import { runOperation } from "./runOperation";

const location = { path: "/bin/sh", env: { PATH: "/bin", MISE_YES: "1", NO_COLOR: "1" } } as const;

describe("runOperation", () => {
  it("keeps a signer refusal after installation a failure, refreshes and offers review and full logs", async () => {
    const stderr = [
      "mise ERROR Failed to install packslip:github.com/aubepkg/aube@latest: lockfile generation would change the recorded signer; previous files were preserved: recorded sigstore-oidc:https://github.com/aubepkg/aube/.github/workflows/release-plz.yml but the new entry has sigstore-oidc:https://github.com/aubepkg/aube/.github/workflows/release.yml (aube@2.12.0 on linux-arm64, packslip:github.com/aubepkg/aube)",
      "previous lockfiles were preserved",
      "mise ERROR Version: 2026.12.5 macos-arm64",
    ].join("\n");
    const run = vi.spyOn(exec, "runMise").mockImplementation(async (_loc, _args, options) => {
      options?.onLine?.("mise ███ 2/2 · installed 0 tools · 2 already installed in 995ms");
      const progress = await mocks.showToast.mock.results[0].value;
      expect(progress.message).toBe("Finishing upgrade…");
      options?.onLine?.("mise downloading artifact for lock-time provenance verification: atuin.tar.gz");
      expect(progress.message).toContain("Verifying");
      return { code: 1, stdout: "Upgraded 196 tools:", stderr };
    });
    const refresh = vi.fn();
    expect(await runOperation(location, upgrade(), refresh)).toMatchObject({ code: 1 });
    const toast = mocks.showToast.mock.lastCall?.[0] as Record<string, { onAction: () => Promise<void> }>;
    expect(toast).toMatchObject({
      style: "failure",
      message: "Verify the new signer for aube@2.12.0. Lockfiles unchanged.",
      primaryAction: { title: "Review Repair" },
      secondaryAction: { title: "Copy Logs" },
    });
    const apply = vi.fn(async () => upgrade());
    vi.spyOn(repairs, "reviewUpgrade").mockResolvedValue({
      title: "Review signer change",
      message: "Old and new signer",
      action: "Back Up, Repair and Retry",
      apply,
    });
    mocks.confirmAlert.mockResolvedValueOnce(false);
    await toast.primaryAction.onAction();
    expect(mocks.confirmAlert).toHaveBeenCalledWith(expect.objectContaining({ message: "Old and new signer" }));
    expect(apply).not.toHaveBeenCalled();
    await toast.secondaryAction.onAction();
    expect(mocks.copy).toHaveBeenCalledWith(stderr);
    expect(run).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
    mocks.confirmAlert.mockResolvedValueOnce(true);
    run.mockResolvedValueOnce({ code: 0, stdout: "", stderr: "" });
    await toast.primaryAction.onAction();
    expect(apply).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledTimes(2);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("keeps verification errors available even when the upgrade exited successfully", async () => {
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    vi.spyOn(repairs, "missingInstalls").mockRejectedValue(new Error("mise ls failed"));
    await runOperation(location, upgrade(undefined, { global: true }));
    const toast = mocks.showToast.mock.lastCall?.[0] as { primaryAction: { onAction: () => Promise<void> } };
    expect(toast).toMatchObject({
      style: "failure",
      title: "Upgrade finished but verification failed",
      primaryAction: { title: "Copy Logs" },
    });
    await toast.primaryAction.onAction();
    expect(mocks.copy).toHaveBeenCalledWith("mise ls failed");
  });

  it("offers to install a missing locked environment after an apparently successful upgrade", async () => {
    const run = vi
      .spyOn(exec, "runMise")
      .mockResolvedValue({ code: 0, stdout: "Upgraded 1 tool:\n  pipx:claude-swap 1.4.0 → 1.7.0\n", stderr: "" });
    vi.spyOn(exec, "miseJson").mockImplementation(async (_loc, args, parse) =>
      args[0] === "ls"
        ? parse(
            {
              "pipx:claude-swap": [{ version: "1.7.0", installed: false, source: { path: "/home/config.local.toml" } }],
            },
            "",
          )
        : parse([{ tool: "pipx:claude-swap", version: "1.7.0", lockfile: "~/.config/mise/mise.local.lock" }], ""),
    );
    await runOperation(location, upgrade(undefined, { global: true }));
    const toast = mocks.showToast.mock.lastCall?.[0] as { primaryAction: { onAction: () => Promise<void> } };
    expect(toast).toMatchObject({
      title: "Upgrade incomplete",
      style: "failure",
      primaryAction: { title: "Review Repair" },
    });
    expect(run).toHaveBeenCalledOnce();
    mocks.confirmAlert.mockResolvedValueOnce(true);
    await toast.primaryAction.onAction();
    expect(run).toHaveBeenLastCalledWith(
      location,
      ["install", "--locked", "--", "pipx:claude-swap"],
      expect.anything(),
    );
  });

  it("does not say an upgrade is finishing while mise still looks up versions", async () => {
    vi.spyOn(exec, "runMise").mockImplementation(async (_loc, _args, options) => {
      const toast = await mocks.showToast.mock.results[0].value;
      options?.onLine?.("mise by @jdx – resolving 1 tool");
      // Without a network the next lookup can take another 20 seconds.
      options?.onLine?.("mise ████████████████ 1/1 · resolved 0 tools · 1 failed in 20.2s");
      options?.onLine?.("mise ████████████████ 1/1 · resolved 1 tool in 1ms");
      expect(toast.message).toBe("resolving 1 tool");
      options?.onLine?.("mise ████████████████ 1/1 · installed 1 tool in 574ms");
      expect(toast.message).toBe("Finishing upgrade…");
      return { code: 0, stdout: "", stderr: "" };
    });
    await runOperation(location, upgrade("jq"));
    expect(mocks.showToast).toHaveBeenLastCalledWith(expect.objectContaining({ title: "jq upgraded" }));
  });

  it("reports through toasts and leaves the window alone by default", async () => {
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    const onSuccess = vi.fn();
    expect(await runOperation(location, upgrade("jq"), onSuccess)).toEqual({ code: 0, stdout: "", stderr: "" });
    expect(mocks.closeMainWindow).not.toHaveBeenCalled();
    expect(mocks.showHUD).not.toHaveBeenCalled();
    expect(mocks.showToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ style: "success", title: "jq upgraded" }),
    );
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it("still reports why mise failed when a full disk also stops Raycast's cache", async () => {
    vi.spyOn(Cache.prototype, "set").mockImplementation(() => {
      throw new Error("Could not store Cache data");
    });
    const stderr = "mise ERROR No space left on device (os error 28)";
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 1, stdout: "", stderr });
    await runOperation(location, upgrade("jq"));
    expect(mocks.showToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ style: "failure", message: "No space left on device (os error 28)" }),
    );
  });

  it("closes the window first and ends with a HUD when closeAfterAction is on", async () => {
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, closeAfterAction: true });
    const runMise = vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    expect(await runOperation(location, upgrade("jq"))).toMatchObject({ code: 0 });
    expect(mocks.closeMainWindow).toHaveBeenCalledWith({ clearRootSearch: false });
    expect(mocks.closeMainWindow.mock.invocationCallOrder[0]).toBeLessThan(runMise.mock.invocationCallOrder[0]);
    expect(mocks.showHUD.mock.calls).toEqual([["jq upgraded"]]);
    expect(mocks.showToast).toHaveBeenCalledOnce();
    expect(mocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ style: "animated" }));
  });

  it("offers Copy Logs on the HUD after a failure when closeAfterAction is on", async () => {
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, closeAfterAction: true });
    const stderr = "mise ERROR no such tool";
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 1, stdout: "", stderr });
    expect(await runOperation(location, upgrade("jq"))).toMatchObject({ code: 1 });
    expect(mocks.showHUD).toHaveBeenCalledOnce();
    const [title, options] = mocks.showHUD.mock.lastCall ?? [];
    expect(title).toBe("Upgrading jq failed: no such tool");
    expect(options).toEqual({ primaryAction: { title: "Copy Logs", onAction: expect.any(Function) } });
    options?.primaryAction?.onAction();
    expect(mocks.copy).toHaveBeenCalledWith(stderr);
  });

  it("offers Copy Logs on the HUD after a partial success", async () => {
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, closeAfterAction: true });
    const stderr = "mise WARN  known vulnerabilities, but no newer version in the configured range: jq@1.8.1";
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "", stderr });
    await runOperation(location, upgradeVulnerable());
    expect(mocks.showHUD).toHaveBeenLastCalledWith(
      "Still vulnerable: jq@1.8.1: No fixed version in the configured range",
      { primaryAction: expect.objectContaining({ title: "Copy Logs" }) },
    );
  });

  it("falls back to a plain HUD when Raycast rejects HUD actions", async () => {
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, closeAfterAction: true });
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 1, stdout: "", stderr: "mise ERROR no such tool" });
    mocks.showHUD.mockRejectedValueOnce(new Error("HUD actions need a running command"));
    await runOperation(location, upgrade("jq"));
    expect(mocks.showHUD.mock.calls).toEqual([
      ["Upgrading jq failed: no such tool", { primaryAction: expect.objectContaining({ title: "Copy Logs" }) }],
      ["Upgrading jq failed: no such tool"],
    ]);
  });

  it("runs a multi-step operation in order and reports success once the last step exits 0", async () => {
    const runMise = vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    const onSuccess = vi.fn();
    expect(await runOperation(location, remove("jq", { configured: true }), onSuccess)).toMatchObject({ code: 0 });
    expect(runMise.mock.calls.map((call) => call[1])).toEqual([
      ["unuse", "jq"],
      ["uninstall", "--all", "jq"],
    ]);
    expect(mocks.showToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ style: "success", title: "jq removed" }),
    );
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it("stops a multi-step operation at the first non-zero exit and reports that step's stderr", async () => {
    const runMise = vi
      .spyOn(exec, "runMise")
      .mockResolvedValueOnce({ code: 1, stdout: "", stderr: "mise ERROR jq is not in any config" });
    const onSuccess = vi.fn();
    expect(await runOperation(location, remove("jq", { configured: true }), onSuccess)).toMatchObject({ code: 1 });
    expect(runMise).toHaveBeenCalledOnce();
    expect(mocks.showToast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        style: "failure",
        title: "Removing jq failed",
        message: "jq is not in any config",
      }),
    );
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("keeps the failure toast with Copy Logs when the window stays open", async () => {
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 1, stdout: "", stderr: "first line\nmise ERROR no such tool" });
    expect(await runOperation(location, upgrade("jq"))).toMatchObject({
      code: 1,
      stderr: expect.stringContaining("no such tool"),
    });
    expect(mocks.showToast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        style: "failure",
        title: "Upgrading jq failed",
        message: "no such tool",
        primaryAction: expect.objectContaining({ title: "Copy Logs" }),
      }),
    );
  });

  it("names the removed config form and opens the config file from a failure on mise 2026.12", async () => {
    const stderr = readFileSync(join(__dirname, "../mise/fixtures/config-env-value-stderr.txt"), "utf8");
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 1, stdout: "", stderr });
    await runOperation(location, upgrade("jq"));
    const toast = mocks.showToast.mock.lastCall?.[0] as { primaryAction: { onAction: () => Promise<void> } };
    expect(toast).toMatchObject({
      style: "failure",
      title: "Upgrading jq failed",
      message: "~/.config/mise/config.toml: replace _.file = { value = … } with _.file = { path = … }",
      primaryAction: expect.objectContaining({ title: "Open Config File" }),
      secondaryAction: expect.objectContaining({ title: "Copy Logs" }),
    });
    await toast.primaryAction.onAction();
    expect(mocks.open).toHaveBeenCalledWith(join(homedir(), ".config/mise/config.toml"));
  });

  it("puts the removed config fix in the HUD when closeAfterAction is on", async () => {
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, closeAfterAction: true });
    const stderr = readFileSync(join(__dirname, "../mise/fixtures/config-env-value-stderr.txt"), "utf8");
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 1, stdout: "", stderr });
    await runOperation(location, upgrade("jq"));
    expect(mocks.showHUD).toHaveBeenLastCalledWith(
      "Upgrading jq failed: ~/.config/mise/config.toml: replace _.file = { value = … } with _.file = { path = … }",
      { primaryAction: expect.objectContaining({ title: "Copy Logs" }) },
    );
  });

  it("puts the operation's retry first on the failure toast and runs it", async () => {
    const stderr = "mise ERROR Failed\n  help: set `allow_low_downloads = true` on `npm:agent-peek`";
    const runMise = vi.spyOn(exec, "runMise").mockResolvedValue({ code: 1, stdout: "", stderr });
    await runOperation(location, addGlobally("npm:agent-peek"));
    const toast = mocks.showToast.mock.lastCall?.[0] as { primaryAction: { onAction: () => Promise<void> } };
    expect(toast).toMatchObject({
      style: "failure",
      primaryAction: expect.objectContaining({ title: "Allow Low Downloads and Retry" }),
      secondaryAction: expect.objectContaining({ title: "Copy Logs" }),
    });
    runMise.mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    await toast.primaryAction.onAction();
    await vi.waitFor(() =>
      expect(runMise).toHaveBeenLastCalledWith(
        location,
        ["use", "-g", "--tool-option", "allow_low_downloads=true", "npm:agent-peek@latest"],
        expect.anything(),
      ),
    );
  });

  it("says which tools were not upgraded when mise exits 0 with the out-of-range warning, and runs the bump", async () => {
    const stderr = readFileSync(join(__dirname, "../mise/fixtures/upgrade-vulnerable-out-of-range-stderr.txt"), "utf8");
    const runMise = vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "", stderr });
    const onSuccess = vi.fn();
    await runOperation(location, upgradeVulnerable({ global: true }), onSuccess);
    const toast = mocks.showToast.mock.lastCall?.[0] as { primaryAction: { onAction: () => Promise<void> } };
    expect(toast).toMatchObject({
      style: "failure",
      title: "Still vulnerable: jq@1.8.1, npm:lodash@4.17.15",
      primaryAction: expect.objectContaining({ title: "Upgrade Past Range" }),
      secondaryAction: expect.objectContaining({ title: "Copy Logs" }),
    });
    expect(onSuccess).toHaveBeenCalledOnce();

    await toast.primaryAction.onAction();
    await vi.waitFor(() =>
      expect(runMise).toHaveBeenLastCalledWith(
        location,
        ["upgrade", "--vulnerable", "--global", "--bump"],
        expect.anything(),
      ),
    );
    await vi.waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(2));
  });

  it("reads the out-of-range warning of the configured run when an inactive run follows it", async () => {
    const stderr = "mise WARN  known vulnerabilities, but no newer version in the configured range: jq@1.8.1";
    const runMise = vi
      .spyOn(exec, "runMise")
      .mockResolvedValueOnce({ code: 0, stdout: "", stderr })
      .mockResolvedValueOnce({ code: 0, stdout: "", stderr: "" });
    const op = upgradeVulnerable({ global: true }, [
      { tool: "node", version: "20.0.0", advisories: [], inactive: true },
    ]);
    await runOperation(location, op);
    expect(runMise).toHaveBeenCalledTimes(2);
    expect(mocks.showToast.mock.lastCall?.[0]).toMatchObject({
      title: "Still vulnerable: jq@1.8.1",
      primaryAction: expect.objectContaining({ title: "Upgrade Past Range" }),
    });
  });

  it.each(["skills", "verification"])(
    "keeps a no-view %s warning visible after a successful last step",
    async (kind) => {
      vi.useFakeTimers();
      environment.entryPointMode = "no-view";
      try {
        vi.spyOn(exec, "runMise")
          .mockResolvedValueOnce({
            code: kind === "skills" ? 1 : 0,
            stdout: "",
            stderr: kind === "skills" ? "mise ERROR could not upgrade skills: review" : "",
          })
          .mockResolvedValueOnce({ code: 0, stdout: "", stderr: "" });
        vi.spyOn(exec, "miseJson").mockImplementation(async (_loc, _args, parse) =>
          parse(kind === "skills" ? {} : [], ""),
        );
        const op = upgradeAll(
          { global: true },
          {
            tools: [{ name: "jq", inactive: true, malformed: true }],
            unchecked: [{ name: "asdf:offline", version: "1", inactive: true }],
          },
        );
        const done = vi.fn();
        const run = runOperation(location, op).then(done);
        await vi.advanceTimersByTimeAsync(2999);
        expect(done).not.toHaveBeenCalled();
        expect(mocks.showToast.mock.lastCall?.[0]).toMatchObject(
          kind === "skills"
            ? { title: "Skills not upgraded: review", message: expect.stringContaining("asdf:offline") }
            : { title: "Upgrade finished but verification failed" },
        );
        await vi.advanceTimersByTimeAsync(1);
        await run;
        expect(done).toHaveBeenCalledOnce();
      } finally {
        environment.entryPointMode = "view";
        vi.useRealTimers();
      }
    },
  );

  it.each([0, 2])("continues past a skill warning and preserves the inactive result (exit %i)", async (code) => {
    const stderr = "mise ERROR could not upgrade skills: review\nmise ERROR Version: 2026.12.5";
    const run = vi
      .spyOn(exec, "runMise")
      .mockResolvedValueOnce({ code: 1, stdout: "", stderr })
      .mockResolvedValueOnce({ code, stdout: "", stderr: code ? "mise ERROR download failed" : "" });
    const op = upgradeAll(
      { global: true },
      { tools: [{ name: "jq", malformed: true, inactive: true }], unchecked: [] },
    );
    vi.spyOn(repairs, "missingInstalls").mockResolvedValue([]);
    await runOperation(location, op);
    expect(run.mock.calls.map((call) => call[1])).toEqual([
      ["upgrade", "--global"],
      ["upgrade", "--inactive", "--", "jq"],
    ]);
    const toast = mocks.showToast.mock.lastCall?.[0] as { primaryAction: { onAction: () => Promise<void> } };
    expect(toast).toMatchObject(
      code
        ? { style: "failure", message: expect.stringContaining("download failed") }
        : { style: "failure", title: "Skills not upgraded: review", message: "All tools were upgraded" },
    );
    await toast.primaryAction.onAction();
    expect(mocks.copy).toHaveBeenCalledWith(expect.stringContaining(stderr));
  });

  it("names a tool the inactive step couldn't check beside the failed skills", async () => {
    const skills = "mise ERROR could not upgrade skills: review";
    const unchecked = "mise WARN  Could not check 1 tool for updates: asdf:x@1";
    vi.spyOn(exec, "runMise")
      .mockResolvedValueOnce({ code: 1, stdout: "", stderr: skills })
      .mockResolvedValueOnce({ code: 0, stdout: "", stderr: unchecked });
    await runOperation(
      location,
      upgradeAll({}, { tools: [{ name: "asdf:x", malformed: true, inactive: true }], unchecked: [] }),
    );
    const toast = mocks.showToast.mock.lastCall?.[0] as { primaryAction: { onAction: () => Promise<void> } };
    expect(toast).toMatchObject({
      title: "Skills not upgraded: review",
      message: "Upgrade finished. Couldn't check asdf:x",
    });
    await toast.primaryAction.onAction();
    expect(mocks.copy).toHaveBeenCalledWith(`${skills}\n${unchecked}`);
  });

  it("stops on a tool failure even if a skills error also appears", async () => {
    const run = vi.spyOn(exec, "runMise").mockResolvedValue({
      code: 1,
      stdout: "",
      stderr: "mise ERROR download failed\nmise ERROR could not upgrade skills: review",
    });
    await runOperation(
      location,
      upgradeAll({}, { tools: [{ name: "jq", malformed: true, inactive: true }], unchecked: [] }),
    );
    expect(run).toHaveBeenCalledOnce();
    expect(mocks.showToast.mock.lastCall?.[0]).toMatchObject({ style: "failure" });
  });

  it("reports unreadable missing-install JSON as a verification failure", async () => {
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    vi.spyOn(exec, "miseJson").mockImplementation(async (_loc, _args, parse) => parse({ jq: [null] }, ""));
    await runOperation(location, upgrade("jq", { global: true }));
    expect(mocks.showToast.mock.lastCall?.[0]).toMatchObject({
      style: "failure",
      title: "Upgrade finished but verification failed",
      primaryAction: { title: "Copy Logs" },
    });
  });

  it("names the skills when only they failed in an upgrade of everything, and refreshes for the tools", async () => {
    vi.spyOn(repairs, "missingInstalls").mockResolvedValue([]);
    const stderr = "mise ERROR could not upgrade skills: review\nmise ERROR Version: 2026.12.5 macos-arm64";
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 1, stdout: "", stderr });
    const onSuccess = vi.fn();
    await runOperation(location, upgrade(undefined, { global: true }), onSuccess);
    expect(mocks.showToast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        style: "failure",
        title: "Skills not upgraded: review",
        message: "All tools were upgraded",
        primaryAction: expect.objectContaining({ title: "Copy Logs" }),
      }),
    );
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  // mise exits 0 for all of these.
  const unuse = uninstall("jq", "1.7.1", { unuse: { configFile: "/c.toml", requested: "1.7.1" } });
  it.each([
    ["failure", "jq not upgraded", upgrade("jq"), "upgrade-out-of-range"],
    ["failure", "jq@1.7.1 not uninstalled", unuse, "unuse-missing-kept"],
    ["failure", "jq@1.7.1 removed from config but still installed", unuse, "unuse-kept"],
    ["failure", "No versions pruned", prune(), "prune-hidden-processes"],
    ["failure", "Upgrade finished. Couldn't check 2 tools", upgradeAll({}), "upgrade-all-unchecked"],
    ["success", "Nothing to upgrade for jq", upgrade("jq"), "upgrade-up-to-date"],
    ["success", "jq@1.7.1 uninstalled", unuse, "unuse-missing"],
    ["success", "Pruned others, kept jq@1.6", prune(), "prune-removed-and-kept"],
  ])('ends in %s with "%s", offers the logs and refreshes the list', async (style, title, op, fixture) => {
    const stderr = readFileSync(join(__dirname, `../mise/fixtures/${fixture}-stderr.txt`), "utf8");
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "", stderr });
    const refresh = vi.fn();
    await runOperation(location, op, refresh);
    expect(mocks.showToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ style, title, primaryAction: expect.objectContaining({ title: "Copy Logs" }) }),
    );
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("still looks for missing installs when an upgrade of everything couldn't check some tools", async () => {
    const stderr = readFileSync(join(__dirname, "../mise/fixtures/upgrade-all-unchecked-stderr.txt"), "utf8");
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "Upgraded 1 tool:\n  jq 1.7 → 1.8\n", stderr });
    vi.spyOn(repairs, "missingInstalls").mockResolvedValue([{ name: "jq", version: "1.8", source: undefined }]);
    await runOperation(location, upgradeAll({ global: true }));
    expect(mocks.showToast).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Upgrade incomplete" }));
  });

  it.each([
    ["does not refresh", prune(), 0],
    ["refreshes, as some tools may be done", upgrade(), 1],
  ])("stops mise on Cancel, shows it in red and %s", async (_name, op, refreshes) => {
    const stopped = vi.fn();
    vi.spyOn(exec, "runMise").mockImplementation(async (_loc, _args, options) => {
      const toast = mocks.showToast.mock.lastCall?.[0] as { primaryAction: { onAction: () => void } };
      expect(options?.signal?.aborted).toBe(false);
      toast.primaryAction.onAction();
      stopped(options?.signal?.aborted);
      return { code: null, stdout: "", stderr: "" };
    });
    const refresh = vi.fn();
    await runOperation(location, op, refresh);
    expect(mocks.showToast).toHaveBeenLastCalledWith(expect.objectContaining({ style: "failure", title: "Cancelled" }));
    expect(stopped).toHaveBeenCalledWith(true);
    expect(refresh).toHaveBeenCalledTimes(refreshes);
  });

  it("does not refresh after an uninstall that failed", async () => {
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 1, stdout: "", stderr: "mise ERROR no such tool" });
    const refresh = vi.fn();
    await runOperation(location, unuse, refresh);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("reports plain success for a vulnerable upgrade that printed no warning", async () => {
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    await runOperation(location, upgradeVulnerable());
    expect(mocks.showToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ style: "success", title: "Vulnerable tools upgraded" }),
    );
  });
});
