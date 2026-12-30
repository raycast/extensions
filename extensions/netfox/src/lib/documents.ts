import { isPort } from "./address";
import { NetfoxFailure } from "./failure";
import { clean } from "./text";

/**
 * The documents `netfox … --json` prints. A field that is `null` was NOT MEASURED: it is never
 * shown, counted or told to Raycast AI as zero, safe or absent. A key an older Netfox does not
 * write reads as `null` too, and one this version does not know is left alone.
 */

/** Netfox raises it only when a field is removed, renamed or changes meaning. */
export const SUPPORTED_SCHEMA = 1;

export type Answer<Body> = Body & {
  /** The version of the Netfox that answered. */
  app: string;
  /** When it answered, in Unix seconds as every time here. */
  asOf: number;
  /** Names and MAC addresses are masked, and some of the data may be invented. */
  demoMode: boolean;
  /** A sentence for each thing this answer cannot say, and what would measure it. */
  notMeasured: string[];
};

export type Device = {
  name: string;
  /** `computer`, `router`, `tv`…; `unknown` when nothing says what it is. */
  kind: string;
  vendor: string | null;
  model: string | null;
  ipv4: string | null;
  ipv6: string | null;
  mac: string | null;
  services: string[];
  thisMac: boolean;
  /** As of `lastSeen`. */
  online: boolean;
  firstSeen: number | null;
  lastSeen: number | null;
  /** Null until its ports are scanned. */
  openPorts: number[] | null;
  /** The oldest reading behind `openPorts` and `risk`. */
  portsReadAt: number | null;
  /** `low`, `medium` or `high`; null until its ports are scanned. */
  risk: string | null;
  riskReasons: string[];
};

export type Finding = { severity: string | null; title: string; why: string; port: number | null };

/** What a service said of itself, and when: a page's title, a certificate, an SSH greeting. */
export type ServiceRead = { from: string; readAt: number | null; facts: [name: string, value: string][] };
export type OpenPort = {
  port: number;
  name: string | null;
  service: string | null;
  readAt: number | null;
  reads: ServiceRead[];
};
export type Connection = Pick<Device, "ipv4" | "ipv6" | "mac" | "online" | "lastSeen"> & { via: string[] };
export type HistoryEvent = { at: number; event: string; from: string | null; to: string | null };
export type DeviceDetail = {
  device: Device;
  hostname: string | null;
  roles: string[];
  connections: Connection[];
  /** Null until its ports are scanned. */
  ports: OpenPort[] | null;
  findings: Finding[];
  /** Findings the user said to accept: not counted in the risk. */
  accepted: { title: string; acceptedAt: number | null }[];
  /** Newest first; null when the history could not be read. */
  history: HistoryEvent[] | null;
};

export type Risk = {
  device: string;
  ipv4: string | null;
  /** From Netfox 0.65 on. */
  mac: string | null;
  online: boolean;
  risk: string | null;
  portsReadAt: number | null;
  findings: Finding[];
};
export type Holder = {
  device: string;
  ipv4: string | null;
  /** From Netfox 0.65 on. */
  mac: string | null;
  online: boolean;
  /** This port's reading: the oldest of the device can be older. */
  readAt: number | null;
};
export type ExposedService = {
  port: number;
  name: string | null;
  service: string | null;
  /** The worst finding on this port; null when no rule speaks of it, which is no verdict that it is safe. */
  severity: string | null;
  devices: Holder[];
};
export type Exposed = {
  scanned: number;
  /** Devices of whose ports nothing is known. */
  notScanned: { device: string; ipv4: string | null }[];
  risks: Risk[];
  services: ExposedService[];
};

export type Listener = {
  port: number;
  process: string;
  /** `loopback`, `everyInterface`, or the one address it is bound to. */
  listensOn: string;
  /** Whether another device could reach it, the macOS firewall aside. */
  openToNetwork: boolean;
  aliases: string[];
  container: string | null;
};
export type Listeners = {
  /** Null when macOS did not give the list: not a Mac with nothing listening. */
  listeners: Listener[] | null;
};

export type Alert = {
  at: number;
  kind: string;
  device: string;
  ipv4: string | null;
  text: string;
  detail: string | null;
};
export type Alerts = { total: number | null; keptDays: number | null; alerts: Alert[] };

// Reading

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, max?: number) => (typeof value === "string" ? clean(value, max) || null : null);
const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
const port = (value: unknown) => (isPort(value) ? value : null);
const texts = (value: unknown) =>
  Array.isArray(value) ? value.map((item) => text(item)).filter((item) => item !== null) : [];
/** A level Netfox gives. `unknown` is its word for a device not scanned: no level. */
const level = (value: unknown) => {
  const read = text(value);
  return read === "unknown" ? null : read;
};

/** Each object of a list, without the ones that are not what they should be. */
const items = <T>(value: unknown, read: (item: Json) => T | null): T[] =>
  Array.isArray(value)
    ? value
        .filter(isObject)
        .map(read)
        .filter((item) => item !== null)
    : [];

/** A list the document must have: without it the answer is not an empty one, it is not an answer. */
function list<T>(body: Json, key: string, read: (item: Json) => T | null): T[] {
  if (!Array.isArray(body[key])) throw new NetfoxFailure("unreadable", `The answer has no ${key}.`);
  return items(body[key], read);
}

const readDevice = (item: Json): Device => ({
  name: text(item.name) ?? text(item.ipv4) ?? text(item.mac) ?? "Unnamed Device",
  kind: text(item.kind) ?? "unknown",
  vendor: text(item.vendor),
  model: text(item.model),
  ipv4: text(item.ipv4),
  ipv6: text(item.ipv6),
  mac: text(item.mac),
  services: texts(item.services),
  thisMac: item.thisMac === true,
  online: item.online === true,
  firstSeen: number(item.firstSeen),
  lastSeen: number(item.lastSeen),
  openPorts: Array.isArray(item.openPorts) ? item.openPorts.filter(isPort) : null,
  portsReadAt: number(item.portsReadAt),
  risk: level(item.risk),
  riskReasons: texts(item.riskReasons),
});

const readFinding = (item: Json): Finding => ({
  severity: level(item.severity),
  title: text(item.title) ?? "Finding",
  why: text(item.why, 1000) ?? "",
  port: port(item.port),
});

const readService = (item: Json): ServiceRead => ({
  from: text(item.from) ?? "service",
  readAt: number(item.readAt),
  facts: isObject(item.facts)
    ? Object.entries(item.facts).flatMap(([name, value]) => {
        const said = text(value);
        return said ? [[clean(name, 40), said] as [string, string]] : [];
      })
    : [],
});

const readPort = (item: Json): OpenPort | null => {
  const at = port(item.port);
  return at === null
    ? null
    : {
        port: at,
        name: text(item.name),
        service: text(item.service),
        readAt: number(item.readAt),
        reads: items(item.reads, readService),
      };
};

export const readDevices = (body: Json) => ({ devices: list(body, "devices", readDevice) });

export function readDeviceDetail(body: Json): DeviceDetail {
  if (!isObject(body.device)) throw new NetfoxFailure("unreadable", "The answer has no device.");
  return {
    device: readDevice(body.device),
    hostname: text(body.hostname),
    roles: texts(body.roles),
    connections: items(body.connections, (item) => ({
      ipv4: text(item.ipv4),
      ipv6: text(item.ipv6),
      mac: text(item.mac),
      via: texts(item.via),
      online: item.online === true,
      lastSeen: number(item.lastSeen),
    })),
    ports: Array.isArray(body.ports) ? items(body.ports, readPort) : null,
    findings: items(body.findings, readFinding),
    accepted: items(body.accepted, (item) => ({
      title: text(item.title) ?? "Finding",
      acceptedAt: number(item.acceptedAt),
    })),
    history: Array.isArray(body.history)
      ? items(body.history, (item) => {
          const [at, event] = [number(item.at), text(item.event)];
          return at === null || event === null ? null : { at, event, from: text(item.from), to: text(item.to) };
        })
      : null,
  };
}

export const readExposed = (body: Json): Exposed => {
  const notScanned = list(body, "notScanned", (item) => ({
    device: text(item.device) ?? "Unnamed Device",
    ipv4: text(item.ipv4),
  }));
  const scanned = number(body.scanned);
  if (scanned === null) throw new NetfoxFailure("unreadable", "The answer does not say how many devices were scanned.");
  return {
    scanned,
    notScanned,
    risks: list(body, "risks", (item) => ({
      device: text(item.device) ?? "Unnamed Device",
      ipv4: text(item.ipv4),
      mac: text(item.mac),
      online: item.online === true,
      risk: level(item.risk),
      portsReadAt: number(item.portsReadAt),
      findings: items(item.findings, readFinding),
    })),
    services: list(body, "services", (item) => {
      const at = port(item.port);
      return at === null
        ? null
        : {
            port: at,
            name: text(item.name),
            service: text(item.service),
            severity: level(item.severity),
            devices: items(item.devices, (holder) => ({
              device: text(holder.device) ?? "Unnamed Device",
              ipv4: text(holder.ipv4),
              mac: text(holder.mac),
              online: holder.online === true,
              readAt: number(holder.readAt),
            })),
          };
    }),
  };
};

export function readListeners(body: Json): Listeners {
  if (body.listeners === null) return { listeners: null };
  return {
    listeners: list(body, "listeners", (item) => {
      const at = port(item.port);
      return at === null
        ? null
        : {
            port: at,
            process: text(item.process) ?? "Unknown Process",
            listensOn: text(item.listensOn) ?? "unknown",
            // not said is not "only this Mac"
            openToNetwork: item.openToNetwork !== false,
            aliases: texts(item.aliases),
            container: text(item.container),
          };
    }),
  };
}

export const readAlerts = (body: Json): Alerts => ({
  total: number(body.total),
  keptDays: number(body.keptDays),
  alerts: list(body, "alerts", (item) => {
    const at = number(item.at);
    return at === null
      ? null
      : {
          at,
          kind: text(item.kind) ?? "alert",
          device: text(item.device) ?? "Unnamed Device",
          ipv4: text(item.ipv4),
          text: text(item.text) ?? "Alert",
          detail: text(item.detail),
        };
  }),
});

/** One printed document as the answer it holds, or the failure that says why it cannot be read. */
export function parseAnswer<Body>(printed: string, readBody: (body: Json) => Body): Answer<Body> {
  let document: unknown;
  try {
    document = JSON.parse(printed);
  } catch {
    throw new NetfoxFailure("unreadable", "What Netfox's command printed is not JSON.");
  }
  if (!isObject(document)) throw new NetfoxFailure("unreadable", "What Netfox's command printed is not an answer.");
  const { schema } = document;
  const app = text(document.app, 40) ?? "?";
  if (typeof schema === "number" && schema > SUPPORTED_SCHEMA) {
    throw new NetfoxFailure(
      "newerFormat",
      `Netfox ${app} answers in format ${schema}, and this extension reads format ${SUPPORTED_SCHEMA}.`,
    );
  }
  const asOf = number(document.asOf);
  if (schema !== SUPPORTED_SCHEMA || asOf === null) {
    throw new NetfoxFailure("unreadable", "The answer does not say its format or its time.");
  }
  return {
    ...readBody(document),
    app,
    asOf,
    demoMode: document.demoMode === true,
    notMeasured: Array.isArray(document.notMeasured)
      ? document.notMeasured.flatMap((sentence) => text(sentence, 600) ?? [])
      : [],
  };
}
