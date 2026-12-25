import { environment, LaunchType, showHUD } from "@raycast/api";

import { providerHooks } from "./agents/provider-hooks.ts";
import { refreshOutcome } from "./agents/usage-cache.ts";

export default async function Command(): Promise<void> {
  const manual = environment.launchType === LaunchType.UserInitiated;
  const results = await Promise.allSettled(
    Object.entries(providerHooks).map(async ([key, provider]) => {
      const outcome = refreshOutcome(await provider.refresh(manual));
      if (outcome.error) console.error(`Usage refresh failed for ${key}: ${outcome.error.type}`);
      return outcome;
    }),
  );
  if (manual) {
    const failed = results.some((result) => result.status === "rejected" || result.value.error);
    const stale = results.some((result) => result.status === "fulfilled" && result.value.heldBack);
    await showHUD(
      failed ? "Some agents failed to refresh" : stale ? "Some agents are showing older usage" : "Usage refreshed",
    );
  }
}
