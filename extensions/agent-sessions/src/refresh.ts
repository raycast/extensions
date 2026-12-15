import type { Snapshot } from "./collector";
import type { CloudProvider, CloudSnapshot } from "./cloud-harnesses";

export function initialLoadPending(
  loadingLocal: boolean,
  providers: CloudProvider[],
  cloud: Partial<Record<CloudProvider, CloudSnapshot>>,
) {
  // A background surface may stop running on its first non-loading render.
  return loadingLocal || providers.some((provider) => !cloud[provider]);
}

export async function readLocalState(
  collect: () => Promise<string>,
  readStorage: () => Promise<Record<string, number>>,
) {
  const [local, storage] = await Promise.allSettled([
    collect().then((json) => JSON.parse(json) as Snapshot),
    readStorage(),
  ]);
  const errors: string[] = [];
  if (local.status === "rejected") {
    errors.push(
      local.reason instanceof Error
        ? local.reason.message
        : "Could not read local sessions",
    );
  }
  if (storage.status === "rejected")
    errors.push("Could not read session preferences");
  return {
    data: local.status === "fulfilled" ? local.value : undefined,
    stored: storage.status === "fulfilled" ? storage.value : undefined,
    error: errors.join(" ") || undefined,
  };
}
