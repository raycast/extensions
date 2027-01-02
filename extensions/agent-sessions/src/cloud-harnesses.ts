import { getPreferenceValues } from "@raycast/api";
import { readDevin, type DevinPreferences } from "./devin";
import type { Provider } from "./harnesses";
import { readLinear, type LinearPreferences } from "./linear";
import type { Session } from "./status";

export interface CloudSnapshot {
  sessions: Session[];
  checkedAt?: number;
  warning?: string;
}

export const cloudReaders = {
  devin: () => readDevin(getPreferenceValues<DevinPreferences>()),
  linear: () => readLinear(getPreferenceValues<LinearPreferences>()),
} satisfies Partial<Record<Provider, () => Promise<CloudSnapshot>>>;

export type CloudProvider = keyof typeof cloudReaders;
export const cloudProviders = Object.keys(cloudReaders) as CloudProvider[];
