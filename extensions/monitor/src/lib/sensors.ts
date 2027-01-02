import { LocalStorage } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readTemperatures } from "swift:../../swift";

const run = promisify(execFile);
export const SELECTION_KEY = "selected-sensors";
/** A widget card shows at most 12 items; CPU and Memory take two of them. */
export const WIDGET_ITEM_LIMIT = 12;
export const MAX_TEMPERATURES = WIDGET_ITEM_LIMIT - 2;

export type Sensor = {
  /** Stable id: `smc:<key>`, `hid:<name>` or `agg:*` for aggregates. */
  id: string;
  name: string;
  group: string;
  celsius: number;
};

type HidReading = { name: string; value: number };
type SmcReading = { key: string; value: number };

const GROUP_ORDER = [
  "CPU",
  "GPU",
  "Battery",
  "Airflow",
  "Memory",
  "Trackpad",
  "Power & Charging",
  "Storage",
  "Other",
  "Other (SMC)",
];

// Apple Silicon SMC keys. CPU, GPU and memory keys follow the Stats app's M1-generation tables;
// Battery and airflow names follow the iSMC key table; trackpad and storage keys were matched against observed readings.
const E_CORES = ["Tp09", "Tp0T"];
const P_CORES = [
  "Tp01",
  "Tp05",
  "Tp0D",
  "Tp0H",
  "Tp0L",
  "Tp0P",
  "Tp0X",
  "Tp0b",
];
const GPU_CLUSTERS = ["Tg05", "Tg0D", "Tg0L", "Tg0T"];
const MEMORY_BANKS = ["Tm02", "Tm06", "Tm08", "Tm09"];

const SMC_NAMES = new Map<string, { name: string; group: string }>([
  ...E_CORES.map((k, i): [string, { name: string; group: string }] => [
    k,
    { name: `Efficiency Core ${i + 1}`, group: "CPU" },
  ]),
  ...P_CORES.map((k, i): [string, { name: string; group: string }] => [
    k,
    { name: `Performance Core ${i + 1}`, group: "CPU" },
  ]),
  ...MEMORY_BANKS.map((k, i): [string, { name: string; group: string }] => [
    k,
    { name: `Memory Bank ${i + 1}`, group: "Memory" },
  ]),
  ["TB0T", { name: "Battery", group: "Battery" }],
  ["TB1T", { name: "Battery Management Unit", group: "Battery" }],
  ["TB2T", { name: "Battery Gas Gauge", group: "Battery" }],
  ["TDBP", { name: "Battery Proximity", group: "Battery" }],
  ["TaLP", { name: "Airflow Left", group: "Airflow" }],
  ["TaRF", { name: "Airflow Right", group: "Airflow" }],
  ["TaLW", { name: "Airflow Left Wall", group: "Airflow" }],
  ["TaRW", { name: "Airflow Right Wall", group: "Airflow" }],
  ["TaLT", { name: "Thunderbolt Left Proximity", group: "Airflow" }],
  ["TaRT", { name: "Thunderbolt Right Proximity", group: "Airflow" }],
  ["Ts0P", { name: "Trackpad", group: "Trackpad" }],
  ["Ts1P", { name: "Trackpad Actuator", group: "Trackpad" }],
  ["TCHP", { name: "Charger Proximity", group: "Power & Charging" }],
  ["TPSP", { name: "Power Supply Proximity", group: "Power & Charging" }],
  ["TW0P", { name: "Wireless Proximity", group: "Power & Charging" }],
  ["TH0x", { name: "SSD", group: "Storage" }],
]);

let gpuCoreCount: Promise<number | undefined> | undefined;
function readGpuCoreCount() {
  gpuCoreCount ??= run("/usr/sbin/ioreg", ["-rc", "AGXAccelerator", "-d", "1"])
    .then(
      ({ stdout }) =>
        Number(/"gpu-core-count"\s*=\s*(\d+)/.exec(stdout)?.[1]) || undefined,
    )
    .catch(() => undefined);
  return gpuCoreCount;
}

function describeHid(raw: string): { name: string; group: string } {
  if (raw === "gas gauge battery")
    return { name: "Battery Gas Gauge", group: "Battery" };
  if (/^NAND/.test(raw)) return { name: "SSD (NAND I/O)", group: "Storage" };
  return { name: raw, group: "Other" };
}

/** Reads SMC and HID temperature sensors through the Swift package in `swift/`. */
export async function readSensors(): Promise<Sensor[]> {
  const [raw, gpuCores] = await Promise.all([
    readTemperatures() as Promise<{ hid: HidReading[]; smc: SmcReading[] }>,
    readGpuCoreCount(),
  ]);
  const sensors: Sensor[] = [];

  const smc = new Map(raw.smc.map((r) => [r.key, r.value]));
  for (const [key, celsius] of smc) {
    const known = SMC_NAMES.get(key);
    sensors.push({
      id: `smc:${key}`,
      ...(known ?? { name: key, group: "Other (SMC)" }),
      celsius,
    });
  }
  const gpuSuffix = gpuCores ? ` (${gpuCores} Cores)` : "";
  for (const [i, key] of GPU_CLUSTERS.entries()) {
    const celsius = smc.get(key);
    if (celsius === undefined) continue;
    const index = sensors.findIndex((s) => s.id === `smc:${key}`);
    sensors[index] = {
      id: `smc:${key}`,
      name: `GPU Cluster ${i + 1}${gpuSuffix}`,
      group: "GPU",
      celsius,
    };
  }

  // The same HID name is reported by several services (one per die/cluster): average them.
  const hid = new Map<string, number[]>();
  for (const { name, value } of raw.hid)
    hid.set(name, [...(hid.get(name) ?? []), value]);
  for (const [name, values] of hid) {
    sensors.push({
      id: `hid:${name}`,
      ...describeHid(name),
      celsius: values.reduce((a, b) => a + b, 0) / values.length,
    });
  }

  let cores = sensors.filter((s) => s.group === "CPU");
  if (cores.length === 0) {
    // Chips without the known core keys: fall back to the PMU die sensors.
    cores = sensors.filter((s) => /^hid:PMU tdie/.test(s.id));
  }
  if (cores.length > 0) {
    sensors.push(
      {
        id: "agg:cpu-avg",
        name: "CPU Average",
        group: "CPU",
        celsius: cores.reduce((a, s) => a + s.celsius, 0) / cores.length,
      },
      {
        id: "agg:cpu-max",
        name: "CPU Hottest Core",
        group: "CPU",
        celsius: Math.max(...cores.map((s) => s.celsius)),
      },
    );
  }

  return sensors.sort(
    (a, b) =>
      GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) ||
      Number(b.id.startsWith("agg:")) - Number(a.id.startsWith("agg:")) ||
      a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}

export const DEFAULT_SELECTION = ["agg:cpu-avg", "smc:TB0T", "smc:TH0x"];

export async function getSelection(): Promise<string[]> {
  const stored = await LocalStorage.getItem<string>(SELECTION_KEY);
  return stored === undefined
    ? DEFAULT_SELECTION
    : (JSON.parse(stored) as string[]);
}

export function formatTemperature(
  celsius: number,
  unit: "celsius" | "fahrenheit",
): string {
  return unit === "fahrenheit"
    ? `${Math.round((celsius * 9) / 5 + 32)}°F`
    : `${Math.round(celsius)}°C`;
}
