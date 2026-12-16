import { homedir } from "node:os";
import { expect, test } from "vitest";
import { toHomebrewUpdates, upgradeArguments } from "./homebrew";

test("combines outdated packages with their app and release notes", () => {
  const updates = toHomebrewUpdates(
    {
      casks: [
        { name: "conductor", installed_versions: ["0.90.1,01M3"], current_version: "0.105.0,01M9", pinned: false },
      ],
      formulae: [{ name: "brotli", installed_versions: ["1.2.0", "1.2.1"], current_version: "1.3.0", pinned: false }],
    },
    {
      casks: [
        {
          token: "conductor",
          name: ["Conductor"],
          homepage: "https://conductor.build/",
          url: "https://cdn.crabnebula.app/asset/01M9",
          artifacts: [{ app: ["Conductor.app"], target: "/Applications/Conductor.app" }, {}],
        },
      ],
      formulae: [
        {
          name: "brotli",
          full_name: "brotli",
          homepage: "https://github.com/google/brotli",
          urls: { stable: { url: "https://github.com/google/brotli/archive/refs/tags/v1.2.1.tar.gz" } },
        },
      ],
    },
  );
  expect(updates).toMatchObject([
    {
      name: "Conductor",
      installedVersion: "0.90.1",
      newVersion: "0.105.0",
      appPaths: ["/Applications/Conductor.app"],
      homepage: "https://conductor.build/",
      releaseNotes: undefined,
    },
    {
      name: "brotli",
      installedVersion: "1.2.1",
      releaseNotes: { format: "url", value: "https://github.com/google/brotli/releases" },
    },
  ]);
});

test("shows a formula from a third-party tap by its own name and homepage", () => {
  const [update] = toHomebrewUpdates(
    {
      casks: [],
      formulae: [
        { name: "stripe/stripe-cli/stripe", installed_versions: ["1.0"], current_version: "1.1", pinned: false },
      ],
    },
    {
      casks: [],
      formulae: [
        {
          name: "stripe",
          full_name: "stripe/stripe-cli/stripe",
          homepage: "https://stripe.com",
          urls: { stable: { url: "https://stripe.com/cli.tgz" } },
        },
      ],
    },
  );
  expect(update).toMatchObject({ name: "stripe", token: "stripe/stripe-cli/stripe", homepage: "https://stripe.com" });
});

test("upgrades an app in the folder it is installed in", () => {
  const details = {
    source: "homebrew",
    id: "rex",
    name: "Rex",
    homepage: "https://example.com",
    installedVersion: "1",
    newVersion: "2",
  } as const;
  const folder = `${homedir()}/Applications`;
  expect(upgradeArguments({ ...details, kind: "cask", token: "rex", appPaths: [`${folder}/Rex.app`] })).toEqual([
    "upgrade",
    "--yes",
    "--cask",
    `--appdir=${folder}`,
    "rex",
  ]);
  expect(upgradeArguments({ ...details, kind: "formula", token: "rex", appPaths: [] })).toEqual([
    "upgrade",
    "--yes",
    "--formula",
    "rex",
  ]);
});
