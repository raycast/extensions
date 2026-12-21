import { getPreferenceValues } from "@raycast/api";
import { GpgConfig } from "./gpg";

type Preferences = {
  gpgPath?: string;
  gnupgHome?: string;
};

/**
 * Raycast resolves preferences at render time; centralising the read keeps the
 * gpg helpers free of UI imports so they stay unit-testable.
 */
export function gpgConfig(): GpgConfig {
  const preferences = getPreferenceValues<Preferences>();
  return {
    binaryPath: preferences.gpgPath,
    home: preferences.gnupgHome,
  };
}
