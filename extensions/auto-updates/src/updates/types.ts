export type InstalledApp = {
  name: string;
  path: string;
  bundleId: string;
  version: string;
  build: string;
};

export type ReleaseNotes = { format: "html" | "markdown" | "text" | "url"; value: string };

export type BundlePackage = {
  url: string;
  format: "zip" | "dmg" | "tar";
  integrity: { kind: "ed25519"; publicKey: string; signature: string } | { kind: "sha512"; digest: string };
};

type UpdateDetails = {
  id: string;
  name: string;
  installedVersion: string;
  newVersion: string;
  releaseNotes?: ReleaseNotes;
};

export type AppStoreUpdate = UpdateDetails & { source: "app-store"; app: InstalledApp; storeUrl: string };

export type HomebrewUpdate = UpdateDetails & {
  source: "homebrew";
  kind: "cask" | "formula";
  token: string;
  homepage: string;
  appPaths: string[];
};

export type SelfUpdate = UpdateDetails & {
  source: "app";
  app: InstalledApp;
  package: BundlePackage | undefined;
};

export type AvailableUpdate = AppStoreUpdate | HomebrewUpdate | SelfUpdate;

export type CheckFailure = { name: string; message: string };

export type CheckResult = { updates: AvailableUpdate[]; failures: CheckFailure[] };

export type WhenRunning = "quit" | "skip";

export type InstallOutcome = "installed" | "opened" | "skipped";

export type Blocker = "app-store" | "manual" | "running";
