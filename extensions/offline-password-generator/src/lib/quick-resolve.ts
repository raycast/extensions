import { clonePasswordConfig } from "./clone-config";
import { allProfiles, resolveDefaultProfile, type ProfileMeta } from "./profile-meta";
import { applyProfile, type PasswordProfile } from "./profiles";
import { configForQuickCommand } from "./quick-dispatch";
import { type PasswordConfig, type QuickCommandMode } from "./types";

export function resolveQuickConfig(
  saved: PasswordConfig,
  mode: QuickCommandMode,
  profiles: readonly PasswordProfile[],
  meta: ProfileMeta | null,
): PasswordConfig {
  const baseline = configForQuickCommand(clonePasswordConfig(saved), mode);
  if (!meta) {
    return baseline;
  }
  const profile = resolveDefaultProfile(meta, mode, allProfiles(profiles));
  if (!profile) {
    return baseline;
  }
  try {
    return applyProfile(clonePasswordConfig(saved), profile);
  } catch {
    return baseline;
  }
}
