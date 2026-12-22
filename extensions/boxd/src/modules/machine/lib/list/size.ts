import type { Machine } from "@boxd-sh/sdk";

const GIBIBYTE = 1024 ** 3;

function memoryGibFromBytes(memoryBytes: number): number {
  const memoryGib = memoryBytes / GIBIBYTE;
  if (Math.abs(memoryGib - Math.round(memoryGib)) < 0.01) {
    return Math.round(memoryGib);
  }
  return Math.round(memoryGib * 10) / 10;
}

/** Matches create-machine size option titles (`1 vCPU · 4 GiB RAM`). */
export function machineListSizeLabel(machine: Machine): string {
  const vcpu = machine.resources.vcpu;
  const memoryGib = memoryGibFromBytes(machine.resources.memoryBytes);
  return `${vcpu} vCPU · ${memoryGib} GiB RAM`;
}
