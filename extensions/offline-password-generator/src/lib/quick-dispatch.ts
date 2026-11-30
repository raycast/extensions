import { type PasswordConfig, type QuickCommandMode } from "./types";

export function configForQuickCommand(config: PasswordConfig, mode: QuickCommandMode): PasswordConfig {
  return { ...config, type: mode };
}
