import { PassCliError } from "../types";

export interface Artifact {
  url: string;
  sha256: string;
  kind: "raw" | "zip";
  binaryName: "pass-cli" | "pass-cli.exe";
  requiredFiles: readonly string[];
}

export const PASS_CLI_VERSION = "2.8.1";
const BASE_URL = `https://proton.me/download/pass-cli/${PASS_CLI_VERSION}`;

const ARTIFACTS: Record<string, Artifact> = {
  "darwin-arm64": {
    url: `${BASE_URL}/pass-cli-macos-aarch64`,
    sha256: "dd601161729ab9df322168da17da8e17d348a5cd8d4d681d938fe36a4dff938b",
    kind: "raw",
    binaryName: "pass-cli",
    requiredFiles: ["pass-cli"],
  },
  "darwin-x64": {
    url: `${BASE_URL}/pass-cli-macos-x86_64`,
    sha256: "c5961c822ea34aecc1d4a2443a3f905d4b7197a7196f4df00b75b24605b4b5ee",
    kind: "raw",
    binaryName: "pass-cli",
    requiredFiles: ["pass-cli"],
  },
  "win32-x64": {
    url: `${BASE_URL}/pass-cli-windows-x86_64.zip`,
    sha256: "69887d1338788cfa522381b31d0770e57d96dcbe541eaa61c3831914ed2fbd67",
    kind: "zip",
    binaryName: "pass-cli.exe",
    requiredFiles: ["pass-cli.exe", "libcrypto-3-x64.dll"],
  },
};

export function resolveArtifact(platform: string, arch: string): Artifact {
  const key = `${platform}-${arch}`;
  const artifact = ARTIFACTS[key];
  if (!artifact) {
    throw new PassCliError(
      `Unsupported platform: ${key}. Supported platforms: ${Object.keys(ARTIFACTS).join(", ")}`,
      "unsupported_platform",
    );
  }
  return artifact;
}
