// Bluetooth devices and their batteries, from three built-in commands that need no permission. Pure.
//
// `system_profiler` knows every paired device, `ioreg` the batteries of keyboards, mice and trackpads, and `pmset` those of
// headphones with their parts and whether they charge. None of them is complete, so the three are joined by address.

export type BatteryPart = { label?: "Left" | "Right" | "Case"; percent: number; charging?: boolean };
export type BluetoothDevice = {
  /** Its address, or its name when that is all there is. */
  id: string;
  name: string;
  /** "Headset", "Magic Trackpad". */
  kind?: string;
  connected: boolean;
  /** Empty when the device does not say. */
  battery: BatteryPart[];
};
export type Bluetooth = { on: boolean; devices: BluetoothDevice[] };

export const BLUETOOTH_COMMANDS: [file: string, args: string[]][] = [
  ["/usr/sbin/system_profiler", ["SPBluetoothDataType", "-json"]],
  ["/usr/sbin/ioreg", ["-r", "-k", "BatteryPercent", "-d", "1", "-w", "0"]],
  ["/usr/bin/pmset", ["-g", "accps", "-xml"]],
];

const ORDER = { Left: 0, Right: 1, Case: 2 };
const address = (s: unknown) => {
  const bare = typeof s === "string" ? s.replace(/[:-]/g, "").toLowerCase() : "";
  return /^[0-9a-f]{12}$/.test(bare) ? bare : undefined;
};
const share = (v: unknown): number | undefined => {
  const n = typeof v === "string" ? parseFloat(v) : v;
  return typeof n === "number" && n >= 0 && n <= 100 ? Math.round(n) : undefined;
};

type Found = { id?: string; name?: string; battery: BatteryPart[] };
type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => !!v && typeof v === "object" && !Array.isArray(v);

function fromProfiler(text: string): Bluetooth | undefined {
  let data: unknown;
  try {
    data = (JSON.parse(text) as { SPBluetoothDataType?: unknown[] }).SPBluetoothDataType?.[0];
  } catch {
    return undefined;
  }
  if (!isDict(data)) return undefined;
  const list = (key: string, connected: boolean) =>
    (Array.isArray(data[key]) ? (data[key] as unknown[]) : []).filter(isDict).flatMap((entry) =>
      Object.entries(entry).flatMap(([name, d]): BluetoothDevice[] => {
        if (!isDict(d)) return [];
        const part = (label: BatteryPart["label"], ...keys: string[]): BatteryPart[] => {
          const percent = keys.map((k) => share(d[k])).find((v) => v !== undefined);
          return percent === undefined ? [] : [{ ...(label && { label }), percent }];
        };
        const parts = [
          ...part("Left", "device_batteryLevelLeft", "Left Battery Level"),
          ...part("Right", "device_batteryLevelRight", "Right Battery Level"),
          ...part("Case", "device_batteryLevelCase"),
        ];
        return [
          {
            id: address(d.device_address) ?? name,
            name,
            ...(typeof d.device_minorType === "string" && { kind: d.device_minorType }),
            connected,
            battery: parts.length ? parts : part(undefined, "device_batteryLevelMain", "device_batteryLevel"),
          },
        ];
      }),
    );
  const state = isDict(data.controller_properties) ? data.controller_properties.controller_state : undefined;
  return {
    on: state !== "attrib_off",
    devices: [...list("device_connected", true), ...list("device_not_connected", false)],
  };
}

function fromIoreg(text: string): Found[] {
  return text.split(/^\+-o /m).flatMap((block): Found[] => {
    const value = (key: string) => new RegExp(`^ *"${key}" = "?([^"\\n]*)"?$`, "m").exec(block)?.[1];
    const percent = share(value("BatteryPercent"));
    if (percent === undefined || value("BluetoothDevice") !== "Yes") return [];
    return [
      {
        id: address(value("DeviceAddress")) ?? address(value("SerialNumber")),
        name: value("Product"),
        battery: [{ percent }],
      },
    ];
  });
}

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

/** A property list written as XML, as far as `pmset` uses it. */
function plist(xml: string): unknown {
  const tokens = [...xml.matchAll(/<(\/?)(dict|array|key|string|integer|real|true|false)\s*(\/?)>([^<]*)/g)];
  let i = 0;
  const value = (): unknown => {
    const [, , tag, empty, text] = tokens[i++] ?? [];
    if (tag === "true" || tag === "false") return tag === "true";
    if (tag !== "dict" && tag !== "array") {
      if (!empty) i++;
      return tag === "integer" || tag === "real" ? Number(text) : decode(text ?? "");
    }
    const out: unknown[] = [];
    while (!empty && i < tokens.length && !tokens[i][1]) out.push(value());
    if (!empty) i++;
    if (tag === "array") return out;
    const dict: Dict = {};
    for (let k = 0; k + 1 < out.length; k += 2) dict[String(out[k])] = out[k + 1];
    return dict;
  };
  return value();
}

function fromPmset(text: string): Found[] {
  const entries = text
    .split("<?xml")
    .map((s) => plist(s.slice(s.indexOf("<plist"))))
    .filter(isDict)
    // The Mac's own battery has no accessory identifier.
    .filter((d) => typeof d["Accessory Identifier"] === "string" && share(d["Current Capacity"]) !== undefined);
  const groups = new Map<unknown, Dict[]>();
  for (const d of entries) {
    const key = d["Group Identifier"] ?? d["Accessory Identifier"];
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const read = (d: Dict): BatteryPart[] => {
    const percent = share(d["Current Capacity"]);
    if (percent === undefined) return [];
    const label = (["Left", "Right", "Case"] as const).find((l) => l === d["Part Identifier"]);
    const charging = typeof d["Is Charging"] === "boolean" ? d["Is Charging"] : undefined;
    return [{ ...(label && { label }), percent, ...(charging !== undefined && { charging }) }];
  };
  return [...groups.values()].map((group): Found => {
    const whole = group.find((d) => d["Part Identifier"] === "Combined");
    const inner = whole && Array.isArray(whole["Combined Parts"]) ? whole["Combined Parts"].filter(isDict) : [];
    const isCase = (d: Dict) => d["Part Identifier"] === "Case" || d["Accessory Category"] === "Audio Battery Case";
    const named = whole ?? group.find((d) => !isCase(d)) ?? group[0];
    const parts = [
      ...inner.flatMap(read),
      ...group.filter((d) => d !== whole).flatMap((d) => read(isCase(d) ? { ...d, "Part Identifier": "Case" } : d)),
    ].filter((p, i, all) => p.label && all.findIndex((q) => q.label === p.label) === i);
    return {
      id: address(named["Accessory Identifier"]),
      name: typeof named.Name === "string" ? named.Name : undefined,
      // Ears that are used as a pair can come as one figure, beside the one of their case.
      battery: parts.some((p) => p.label !== "Case")
        ? parts
        : [...read({ ...named, "Part Identifier": "" }), ...(group.length > 1 ? parts : [])],
    };
  });
}

/** Joins what the three commands printed. Nothing when the list of devices itself could not be read. */
export function parseBluetooth(profiler: string, ioreg: string, pmset: string): Bluetooth | undefined {
  const base = fromProfiler(profiler);
  if (!base) return undefined;
  const devices = base.devices.map((d) => ({ ...d }));
  // `pmset` is the only one that knows about charging, so it goes last and wins.
  for (const found of [...fromIoreg(ioreg), ...fromPmset(pmset)]) {
    const device =
      devices.find((d) => found.id !== undefined && d.id === found.id) ??
      devices.find((d, _, all) => d.name === found.name && all.filter((o) => o.name === d.name).length === 1);
    if (device) {
      device.connected = true;
      device.battery = found.battery;
    } else if (found.name)
      devices.push({ id: found.id ?? found.name, name: found.name, connected: true, battery: found.battery });
  }
  for (const d of devices)
    d.battery = [...d.battery].sort((a, b) => (a.label ? ORDER[a.label] : -1) - (b.label ? ORDER[b.label] : -1));
  return { on: base.on, devices };
}

export type BatteryRow = { label: string; part: BatteryPart };
/** Every battery of a connected device, the emptiest first. */
export const batteryRows = (b: Bluetooth): BatteryRow[] =>
  b.devices
    .filter((d) => d.connected)
    .flatMap((d) =>
      d.battery.map((part) => ({ label: part.label ? `${d.name}, ${part.label.toLowerCase()}` : d.name, part })),
    )
    .sort((a, b) => a.part.percent - b.part.percent);
