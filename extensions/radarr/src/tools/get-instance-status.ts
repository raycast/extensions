import { radarrRequest, resolveInstance } from "@/lib/api/radarr-client";
import { getActiveRadarrInstance, getRadarrInstances, type RadarrInstance } from "@/lib/types/config";
import type { HealthCheck, SystemStatus } from "@/lib/types/system";

type Input = {
  /** Name of the Radarr instance to check. Omit to check every configured instance. */
  instance?: string;
};

async function checkInstance(instance: RadarrInstance, activeName: string) {
  const base = { name: instance.name, url: instance.url, isActive: instance.name === activeName };

  try {
    const [status, health] = await Promise.all([
      radarrRequest<SystemStatus>(instance, "/system/status"),
      radarrRequest<HealthCheck[]>(instance, "/health"),
    ]);

    return {
      ...base,
      online: true,
      version: status.version,
      os: [status.osName, status.osVersion].filter(Boolean).join(" ") || undefined,
      healthIssues: health
        .filter(check => check.type !== "ok")
        .map(check => ({ type: check.type, source: check.source, message: check.message, wikiUrl: check.wikiUrl })),
    };
  } catch (error) {
    return { ...base, online: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Checks whether the configured Radarr instances are reachable and reports their version and health warnings.
 */
export default async function tool(input: Input) {
  const activeName = getActiveRadarrInstance().name;
  const instances = input.instance?.trim() ? [resolveInstance(input.instance)] : getRadarrInstances();

  return { instances: await Promise.all(instances.map(instance => checkInstance(instance, activeName))) };
}
