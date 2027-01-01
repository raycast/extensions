import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { Cask, Formula } from "../types";
import { originUrl, packagePageUrl, webUrl } from "./packagePage";

const prefix = vi.hoisted(() => ({ dir: "" }));
vi.mock("./paths", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./paths")>()),
  brewPath: (suffix: string) => `${prefix.dir}/${suffix}`,
}));

const formula = (fields: object) => fields as unknown as Formula;
const cask = (fields: object) => fields as unknown as Cask;
const remotes: Record<string, string> = {
  "jundot/omlx": "https://github.com/jundot/omlx",
  "updatest/tap": "https://github.com/updatest/tap.git",
  "acme/lab": "https://gitlab.com/acme/homebrew-lab.git",
};
const url = (item: Cask | Formula) => packagePageUrl(item, (tap) => remotes[tap]);

describe("packagePageUrl", () => {
  it("keeps formulae.brew.sh for core and cask", () => {
    expect(url(formula({ name: "wget", tap: "homebrew/core", ruby_source_path: "Formula/w/wget.rb" }))).toBe(
      "https://formulae.brew.sh/formula/wget",
    );
    expect(url(cask({ token: "firefox", tap: "homebrew/cask" }))).toBe("https://formulae.brew.sh/cask/firefox");
    expect(url(formula({ name: "wget" }))).toBe("https://formulae.brew.sh/formula/wget");
  });

  it("links a tapped package's file in the tap's real repository, whatever it is named", () => {
    expect(url(formula({ name: "omlx", tap: "jundot/omlx", ruby_source_path: "Formula/omlx.rb" }))).toBe(
      "https://github.com/jundot/omlx/blob/HEAD/Formula/omlx.rb",
    );
  });

  it("falls back to brew's homebrew- naming when the tap is not on disk", () => {
    expect(url(formula({ name: "rx", tap: "chrismessina/tap", ruby_source_path: "Formula/rx.rb" }))).toBe(
      "https://github.com/chrismessina/homebrew-tap/blob/HEAD/Formula/rx.rb",
    );
  });

  it("opens the repository when brew gives no file path, or the host is not GitHub", () => {
    expect(url(cask({ token: "updatest@beta", tap: "updatest/tap", ruby_source_path: null }))).toBe(
      "https://github.com/updatest/tap",
    );
    expect(url(formula({ name: "steipete/tap/birdclaw" }))).toBe("https://github.com/steipete/homebrew-tap");
    expect(url(formula({ name: "x", tap: "acme/lab", ruby_source_path: "Formula/x.rb" }))).toBe(
      "https://gitlab.com/acme/homebrew-lab",
    );
  });
});

describe("webUrl", () => {
  it("turns any clone URL into its web page, without credentials", () => {
    expect(webUrl("git@github.com:acme/homebrew-tap.git")).toBe("https://github.com/acme/homebrew-tap");
    expect(webUrl("ssh://git@github.com/acme/homebrew-tap")).toBe("https://github.com/acme/homebrew-tap");
    expect(webUrl("https://user:example-token@github.com/acme/homebrew-tap.git")).toBe(
      "https://github.com/acme/homebrew-tap",
    );
    expect(webUrl("https://me@git.example.org:8443/acme/tap.git")).toBe("https://git.example.org:8443/acme/tap");
    expect(webUrl("ssh://git@git.example.org:2222/acme/tap.git")).toBe("https://git.example.org/acme/tap");
    expect(webUrl("https://me@example.com:example-token@github.com/acme/homebrew-tap.git")).toBe(
      "https://github.com/acme/homebrew-tap",
    );
    expect(webUrl("https://me:example@token@github.com/acme/homebrew-tap")).toBe(
      "https://github.com/acme/homebrew-tap",
    );
    expect(webUrl("ssh://me@example.com:example-token@github.com/acme/homebrew-tap")).toBe(
      "https://github.com/acme/homebrew-tap",
    );
    expect(webUrl("https://github.com:443/acme/homebrew-tap")).toBe("https://github.com/acme/homebrew-tap");
    expect(webUrl("/Users/example/homebrew-tap")).toBeUndefined();
  });
});

describe("originUrl", () => {
  it("reads origin's url, not another remote's", () => {
    const config =
      '[core]\n\tbare = false\n[remote "fork"]\n\turl = https://github.com/b/b\n[remote "origin"]\n\turl = https://github.com/a/a\n';
    expect(originUrl(config)).toBe("https://github.com/a/a");
    expect(originUrl("[core]\n\tbare = false\n")).toBeUndefined();
  });
});

describe("the tap's repository on disk", () => {
  prefix.dir = mkdtempSync(join(tmpdir(), "brew-package-page-"));
  afterAll(() => rmSync(prefix.dir, { recursive: true, force: true }));

  // Intel keeps Homebrew's repository in a folder under the prefix.
  it.each(["Library", "Homebrew/Library"])("follows a tap re-added from another repository (%s)", (library) => {
    const git = join(prefix.dir, library, "Taps/acme/homebrew-tools/.git");
    mkdirSync(git, { recursive: true });
    const item = formula({ name: "x", tap: "acme/tools", ruby_source_path: "Formula/x.rb" });
    for (const repo of ["acme/first", "other/second"]) {
      writeFileSync(join(git, "config"), `[remote "origin"]\n\turl = https://github.com/${repo}\n`);
      expect(packagePageUrl(item)).toBe(`https://github.com/${repo}/blob/HEAD/Formula/x.rb`);
    }
    rmSync(join(prefix.dir, library), { recursive: true });
  });
});
