import type { Machine } from "@boxd-sh/sdk";

export function machineDisplayName(machine: Machine): string {
  const name = machine.name.trim();
  if (name.length > 0) {
    return name;
  }
  return machine.id;
}
