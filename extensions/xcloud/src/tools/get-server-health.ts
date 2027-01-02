import { api } from "../lib/api";
import { usageOf } from "../lib/format";

type Input = {
  /** A server uuid from list-servers. */
  serverUuid: string;
};

export default async function tool({ serverUuid }: Input) {
  const [monitoring, services] = await Promise.all([api.monitoring(serverUuid), api.services(serverUuid)]);
  const { cpu, memory, disk } = usageOf(monitoring);
  return {
    cpuPercent: cpu,
    memoryPercent: memory,
    diskPercent: disk,
    measuredAt: monitoring?.recorded_at,
    services: services.map(({ name, label, status, version, can_restart }) => ({
      name,
      label,
      status,
      version,
      canRestart: can_restart ?? false,
    })),
  };
}
