export interface MachineProject {
  /** Only sent once ClaudeScope knows more than one machine. */
  sources?: { machineId: string; isLocal: boolean }[];
}

/** The name of the machine a session was synced from; undefined for a session
 * of this Mac, or when the projects do not tell which machine is this one. */
export function syncedMachineLabel(
  { machineId, machineName }: { machineId?: string; machineName?: string },
  projects: readonly MachineProject[],
): string | undefined {
  if (!machineId) return undefined;
  const sources = projects.flatMap((project) => project.sources ?? []);
  const listed = sources.find((source) => source.machineId === machineId);
  const isRemote = listed ? !listed.isLocal : sources.some((source) => source.isLocal);
  if (!isRemote) return undefined;
  return machineName && machineName !== machineId ? machineName : machineId.slice(0, 8);
}
