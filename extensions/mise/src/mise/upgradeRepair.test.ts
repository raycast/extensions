import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as exec from "./exec";
import { upgrade } from "./operations";
import { missingInstalls, reviewUpgrade } from "./upgradeRepair";

const project = "github.com/aubepkg/aube";
const workflow = `https://${project}/.github/workflows/`;
const previous = "sigstore-oidc:" + workflow + "release-plz.yml";
const proposed = "sigstore-oidc:" + workflow + "release.yml";
const issue = { name: "aube", version: "2.12.0", previous, proposed };
const op = upgrade(undefined, { global: true });
const entry = (version: string, signer: string) => `[[tools.aube]]
version = "${version}"
backend = "packslip:${project}"
specifiers = ["latest"]

[tools.aube."platforms.macos-arm64"]
signer = "${signer}"
repository_ids = { repository = "42" }
checksum = "sha256:abcd"
url = "https://${project}/releases/${version}"
`;
const original = `lockfile_version = 3
[[tools.age]]
version = "1"

${entry("2.2.16", previous)}
[[tools.bun]]
version = "2"
`;
const generated = "lockfile_version = 3\n" + entry("2.12.0", proposed);

describe("missingInstalls", () => {
  const loc = { path: "mise", env: { PATH: "/bin", MISE_YES: "1", NO_COLOR: "1" } } as const;
  const read = (raw: unknown) => {
    vi.spyOn(exec, "miseJson").mockImplementation(async (_loc, _args, parse) => parse(raw, ""));
    return missingInstalls(loc);
  };
  it("accepts an empty report", async () => {
    await expect(read({})).resolves.toEqual([]);
  });
  it.each(
    [
      null,
      [],
      { jq: {} },
      { jq: [] },
      { jq: [null] },
      { jq: [{ version: "1" }] },
      { jq: [{ installed: false, version: 1 }] },
      {
        jq: [
          { installed: false, version: "1" },
          { installed: false, version: "" },
        ],
      },
      { jq: [{ installed: true, version: "1" }] },
      { jq: [{ installed: false, version: "1", source: { path: "  " } }] },
      { jq: [{ installed: false, version: "1", source: 12 }] },
    ].map((raw) => ({ raw })),
  )("rejects malformed report $raw", async ({ raw }) => {
    await expect(read(raw)).rejects.toBeInstanceOf(exec.MiseOutputError);
  });
});

describe("Packslip upgrade repair", () => {
  let dir: string;
  let file: string;
  let candidate: string;
  let pinned: string;
  const location = () =>
    ({ path: "/bin/false", env: { PATH: "/bin", MISE_YES: "1", NO_COLOR: "1", MISE_CONFIG_DIR: dir } }) as const;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "mise-repair-test-"));
    file = join(dir, "mise.local.lock");
    await writeFile(file, original);
    await writeFile(join(dir, "config.local.toml"), '[tools]\naube = "latest"\n');
    pinned = workflow + "release.yml";
    candidate = generated;
    vi.spyOn(exec, "miseJson").mockImplementation(async (_loc, args, parse) => {
      if (args[0] === "lock") return parse([{ tool: "aube", version: "2.2.16", lockfile: file }], "");
      if (args[0] === "packslip")
        return parse(
          { [project]: { scheme: "sigstore-oidc", signer: pinned, forge: { project, repository_id: "42" } } },
          "",
        );
      throw new Error("Unexpected query");
    });
    vi.spyOn(exec, "runMise").mockImplementation(async (_loc, args) => {
      if (args[0] !== "-C" || args[1] === dir || args[2] !== "lock") throw new Error("Expected isolated lock");
      if (!args.includes("--check")) await writeFile(join(args[1], "mise.lock"), candidate);
      return { code: 0, stdout: "", stderr: "" };
    });
  });
  afterEach(async () => rm(dir, { recursive: true, force: true }));

  it("only regenerates the reviewed entry and saves an exact backup before retry", async () => {
    const plan = await reviewUpgrade(location(), issue, op);
    expect(plan.message).toContain(previous);
    expect(plan.message).toContain(proposed);
    expect(plan.message).toContain(file);
    expect(plan.message).toContain("mise upgrade --global");
    expect(exec.runMise).not.toHaveBeenCalled();
    expect(await plan.apply()).toBe(op);
    expect(await readFile(file, "utf8")).toBe(original.replace(entry("2.2.16", previous), entry("2.12.0", proposed)));
    const backup = (await readdir(dir)).find((name) => name.endsWith(".bak"));
    expect(await readFile(join(dir, backup!), "utf8")).toBe(original);
  });

  it("refuses a signer that is not already pinned", async () => {
    pinned = workflow + "unreviewed.yml";
    await expect(reviewUpgrade(location(), issue, op)).rejects.toThrow(/pin/);
    expect(exec.runMise).not.toHaveBeenCalled();
  });

  it.each([
    generated.replace("2.12.0", "2.12.1"),
    generated.replace(proposed, previous),
    generated.replace('"42"', '"43"'),
    generated + '\n[[tools.injected]]\nversion = "1"',
  ])("rejects changed release, signer, repository or unrelated edits %#", async (text) => {
    candidate = text;
    const plan = await reviewUpgrade(location(), issue, op);
    await expect(plan.apply()).rejects.toThrow();
    expect(await readFile(file, "utf8")).toBe(original);
  });

  it("checks the pin again after confirmation and before regenerating", async () => {
    const plan = await reviewUpgrade(location(), { name: issue.name, version: issue.version }, op);
    pinned = workflow + "changed.yml";
    await expect(plan.apply()).rejects.toThrow(/pin changed/);
    expect(exec.runMise).not.toHaveBeenCalled();
    expect(await readFile(file, "utf8")).toBe(original);
  });

  it("leaves the lock alone when mise rejects the candidate", async () => {
    const plan = await reviewUpgrade(location(), issue, op);
    vi.mocked(exec.runMise).mockResolvedValueOnce({ code: 1, stdout: "", stderr: "mise ERROR verification failed" });
    await expect(plan.apply()).rejects.toThrow("verification failed");
    expect(await readFile(file, "utf8")).toBe(original);
  });

  it("refuses to install over a home configuration override", async () => {
    vi.mocked(exec.miseJson).mockImplementation(async (_loc, args, parse) =>
      args[0] === "lock"
        ? parse([{ tool: "aube", version: issue.version, lockfile: file }], "")
        : parse(
            {
              aube: [
                {
                  version: issue.version,
                  installed: false,
                  source: { path: args.includes("--global") ? "config.toml" : "mise.toml" },
                },
              ],
            },
            "",
          ),
    );
    await expect(reviewUpgrade(location(), { name: issue.name, version: issue.version }, op)).rejects.toThrow(
      /global and home/,
    );
    expect(exec.runMise).not.toHaveBeenCalled();
  });

  it("preserves edits made while reviewing", async () => {
    const plan = await reviewUpgrade(location(), issue, op);
    await writeFile(file, original + "# changed\n");
    await expect(plan.apply()).rejects.toThrow(/changed/);
    expect(await readFile(file, "utf8")).toBe(original + "# changed\n");
  });
});
