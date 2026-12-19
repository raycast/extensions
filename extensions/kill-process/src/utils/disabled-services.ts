import { ServiceStartMode, ServiceStatus } from "./windows-services";

/**
 * The services this extension has disabled, remembered so that they can be enabled again.
 * Once a service is disabled its processes are gone from the list, and without this record
 * the only way back would be the Windows services console.
 */
export type DisabledService = {
  name: string;
  displayName: string;
  /** The start mode the service had before, which enabling puts back. */
  restoreTo: ServiceStartMode;
  /** Identifies the executable that was disabled; see `hashServicePath`. Absent in old records. */
  pathHash?: string;
};

/** More than this is not shown: the section must not outgrow the page of processes below it. */
export const MAX_SHOWN_DISABLED_SERVICES = 10;

const START_MODES: ServiceStartMode[] = ["Automatic", "Delayed", "Manual", "Disabled", "Other"];
const PATH_HASH = /^[0-9a-f]{64}$/;

/** Service names are not case sensitive. */
function isSameService(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/**
 * Reads the stored record. Entries without a name are dropped and a service listed twice is
 * kept once. An entry whose start mode cannot be read is kept and restored as manual: a
 * service that starts on demand is the safe way back, losing the entry is not.
 */
export function parseDisabledServices(text: string | undefined): DisabledService[] {
  if (!text) {
    return [];
  }

  let stored: unknown;
  try {
    stored = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(stored)) {
    return [];
  }

  const services: DisabledService[] = [];
  for (const item of stored as (Partial<DisabledService> | null)[]) {
    if (!item || typeof item.name !== "string" || item.name === "") {
      continue;
    }
    const name = item.name;
    if (services.some((service) => isSameService(service.name, name))) {
      continue;
    }
    services.push({
      name,
      displayName: typeof item.displayName === "string" && item.displayName ? item.displayName : name,
      restoreTo: START_MODES.includes(item.restoreTo as ServiceStartMode)
        ? (item.restoreTo as ServiceStartMode)
        : "Manual",
      ...(typeof item.pathHash === "string" && PATH_HASH.test(item.pathHash) ? { pathHash: item.pathHash } : {}),
    });
  }
  return services;
}

/**
 * Notes a service that is about to be disabled. `currentStartMode` is how it is set up right
 * now. An entry it already has is kept only when the service is still disabled: then it
 * holds the mode from before the first time. Otherwise someone enabled the service again
 * elsewhere, the old entry is stale, and the current mode is what to go back to.
 */
export function recordDisabledService(
  services: DisabledService[],
  service: DisabledService,
  currentStartMode: ServiceStartMode,
): DisabledService[] {
  const existing = services.find((item) => isSameService(item.name, service.name));
  if (existing && currentStartMode === "Disabled") {
    return services;
  }
  return [...services.filter((item) => !isSameService(item.name, service.name)), service];
}

export function removeDisabledService(services: DisabledService[], name: string): DisabledService[] {
  return services.filter((item) => !isSameService(item.name, name));
}

/**
 * Drops the entries Windows no longer agrees with: services that were removed, or enabled
 * again by other means. Entries Windows was not asked about, or did not answer for, stay.
 *
 * `changedSince` holds the lower-case names of services this extension acted on after
 * Windows was asked. For those the answer describes the service before the change, so their
 * entries are left alone.
 */
export function reconcileDisabledServices(
  services: DisabledService[],
  statuses: ServiceStatus[],
  changedSince: ReadonlySet<string> = new Set(),
): DisabledService[] {
  return services.filter((service) => {
    if (changedSince.has(service.name.toLowerCase())) {
      return true;
    }
    const status = statuses.find((item) => isSameService(item.name, service.name));
    return !status || (status.exists && status.startMode === "Disabled");
  });
}

export function matchesDisabledService(service: DisabledService, query: string): boolean {
  const text = query.trim().toLowerCase();
  return text === "" || service.name.toLowerCase().includes(text) || service.displayName.toLowerCase().includes(text);
}
