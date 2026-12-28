import { getPreferenceValues } from "@raycast/api";
import { createSpawnCommandRunner, resolveCliPath } from "./cli-runner";
import { NordPassClient } from "./nordpass-client";
import { NordPassCliError } from "./types";

export interface NordPassPreferences {
  cliPath?: string;
  defaultAccount?: string;
  primaryAction?: "paste" | "copy";
}

export interface CreatedClient {
  client: NordPassClient;
  cliPath: string;
  preferences: NordPassPreferences;
}

export function createNordPassClient(): CreatedClient {
  const preferences = getPreferenceValues<NordPassPreferences>();
  const hasCustomPath = Boolean(preferences.cliPath?.trim());
  const cliPath = resolveCliPath({ customPath: preferences.cliPath });

  if (!cliPath) {
    if (hasCustomPath) {
      throw new NordPassCliError("CLI_NOT_FOUND", "Configured NordPass CLI path was not found or is not executable.", {
        hints: ["Check 'NordPass CLI Path' in extension preferences or leave it blank to auto-detect."],
      });
    }
    throw new NordPassCliError("CLI_NOT_FOUND", "NordPass CLI (np) was not found on this Mac.", {
      hints: [
        "Install it with: curl -fsSL https://downloads.npass.app/cli/install.sh | bash",
        "Or set the full path to np in extension preferences.",
      ],
    });
  }

  const client = new NordPassClient({
    runner: createSpawnCommandRunner(cliPath),
    account: preferences.defaultAccount,
  });

  return { client, cliPath, preferences };
}
