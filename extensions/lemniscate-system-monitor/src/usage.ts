import os from "os";
import si from "systeminformation";

export interface Usage {
  cpu: number;
  cores: number[];
  memUsed: number;
  memTotal: number;
}

export async function getUsage(): Promise<Usage> {
  const [load, mem] = await Promise.all([si.currentLoad(), getMemory()]);
  return { cpu: load.currentLoad, cores: load.cpus.map((c) => c.load), memUsed: mem.used, memTotal: mem.total };
}

async function getMemory() {
  // si.mem() starts a PowerShell process on Windows only to read the swap, which isn't shown.
  if (process.platform === "win32") {
    return { used: os.totalmem() - os.freemem(), total: os.totalmem() };
  }
  const mem = await si.mem();
  return { used: mem.active, total: mem.total };
}
