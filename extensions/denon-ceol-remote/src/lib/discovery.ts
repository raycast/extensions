import dgram from "node:dgram";
import { URL } from "node:url";
import { Bonjour } from "bonjour-service";

export interface DiscoveryCandidate {
  name: string;
  manufacturer: string;
  modelName: string;
  host: string;
  source: "ssdp" | "bonjour";
}

export interface BonjourServiceLike {
  name: string;
  host?: string;
  addresses?: string[];
  type?: string;
}

function pickIpv4Address(addresses: string[] | undefined): string | null {
  return (
    addresses?.find((address) => /^\d{1,3}(?:\.\d{1,3}){3}$/.test(address)) ??
    null
  );
}

function getXmlTagValue(xml: string, tagName: string): string {
  const match = xml.match(new RegExp(`<${tagName}>(.*?)</${tagName}>`, "is"));
  return match?.[1]?.trim() || "unknown";
}

export function extractSsdpLocation(response: string): string | null {
  const match = response.match(/^LOCATION:\s*(.+)$/im);
  return match?.[1]?.trim() ?? null;
}

export function parseDeviceDescription(
  location: string,
  xml: string,
): DiscoveryCandidate {
  const url = new URL(location);

  return {
    name: getXmlTagValue(xml, "friendlyName"),
    manufacturer: getXmlTagValue(xml, "manufacturer"),
    modelName: getXmlTagValue(xml, "modelName"),
    host: url.hostname,
    source: "ssdp",
  };
}

export function isLikelyDenonDevice(candidate: DiscoveryCandidate): boolean {
  const haystack = [
    candidate.name,
    candidate.manufacturer,
    candidate.modelName,
    candidate.host,
  ]
    .join(" ")
    .toLowerCase();
  return ["denon", "dra-n5", "rcd-n8", "ceol", "marantz"].some((term) =>
    haystack.includes(term),
  );
}

export function mapBonjourServiceToCandidate(
  service: BonjourServiceLike,
): DiscoveryCandidate {
  return {
    name: service.name,
    manufacturer: "unknown",
    modelName: "unknown",
    host: pickIpv4Address(service.addresses) ?? service.host ?? "unknown",
    source: "bonjour",
  };
}

function dedupeCandidates(
  candidates: DiscoveryCandidate[],
): DiscoveryCandidate[] {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key = `${candidate.host}:${candidate.name}`;
    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

const MAX_DESCRIPTIONS = 24;
const MAX_CONCURRENT = 4;
const MAX_DESCRIPTION_BYTES = 128 * 1024;
const FETCH_TIMEOUT_MS = 1500;

async function readDescription(response: Response) {
  if (!response.body) return;
  if (
    !response.ok ||
    Number(response.headers.get("content-length")) > MAX_DESCRIPTION_BYTES
  ) {
    await response.body.cancel();
    return;
  }

  // Also count decoded bytes for compressed or chunked responses.
  const reader = response.body.getReader();
  const buffer = Buffer.alloc(MAX_DESCRIPTION_BYTES);
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return buffer.toString("utf8", 0, length);
    if (length + value.byteLength > MAX_DESCRIPTION_BYTES) {
      await reader.cancel();
      return;
    }
    buffer.set(value, length);
    length += value.byteLength;
  }
}

async function addSsdpCandidateFromLocation(
  location: string,
  candidates: DiscoveryCandidate[],
  deadline: AbortSignal,
) {
  try {
    const response = await fetch(location, {
      redirect: "error",
      signal: AbortSignal.any([
        deadline,
        AbortSignal.timeout(FETCH_TIMEOUT_MS),
      ]),
    });

    const xml = await readDescription(response);
    if (!xml) return;
    const candidate = parseDeviceDescription(location, xml);

    if (isLikelyDenonDevice(candidate)) {
      candidates.push(candidate);
    }
  } catch {
    // Ignore device description fetch failures and keep listening.
  }
}

export async function discoverViaSsdp(
  timeoutMs = 2500,
): Promise<DiscoveryCandidate[]> {
  const socket = dgram.createSocket("udp4");
  const candidates: DiscoveryCandidate[] = [];
  const seenLocations = new Set<string>();
  const deadline = AbortSignal.timeout(timeoutMs + FETCH_TIMEOUT_MS);
  const queued: string[] = [];
  const workers: Promise<void>[] = [];
  let active = 0;

  async function drainQueue() {
    active++;
    try {
      while (queued.length && !deadline.aborted) {
        const location = queued.shift()!;
        await addSsdpCandidateFromLocation(location, candidates, deadline);
      }
    } finally {
      active--;
    }
  }

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.close();
      resolve();
    }, timeoutMs);

    socket.on("error", (error) => {
      clearTimeout(timeout);
      socket.close();
      reject(error);
    });

    socket.on("message", (message, sender) => {
      if (seenLocations.size >= MAX_DESCRIPTIONS) return;
      const location = extractSsdpLocation(message.toString("utf8"));

      if (!location || seenLocations.has(location)) {
        return;
      }

      // Only request the description from the device that replied.
      try {
        const url = new URL(location);
        if (
          !["http:", "https:"].includes(url.protocol) ||
          url.hostname !== sender.address ||
          url.username ||
          url.password
        ) {
          return;
        }
      } catch {
        return;
      }

      seenLocations.add(location);

      queued.push(location);
      if (active < MAX_CONCURRENT) workers.push(drainQueue());
    });

    socket.bind(0, () => {
      socket.setBroadcast(true);
      socket.setMulticastTTL(2);

      socket.send(
        Buffer.from(
          [
            "M-SEARCH * HTTP/1.1",
            "HOST: 239.255.255.250:1900",
            'MAN: "ssdp:discover"',
            "MX: 2",
            "ST: ssdp:all",
            "",
            "",
          ].join("\r\n"),
        ),
        1900,
        "239.255.255.250",
      );
    });

    socket.on("close", () => {
      clearTimeout(timeout);
      resolve();
    });
  });

  await Promise.all(workers);

  return dedupeCandidates(candidates);
}

export async function discoverViaBonjour(
  timeoutMs = 2500,
): Promise<DiscoveryCandidate[]> {
  const bonjour = new Bonjour();
  const candidates: DiscoveryCandidate[] = [];
  const serviceTypes = ["raop", "airplay"];

  await new Promise<void>((resolve) => {
    setTimeout(() => {
      bonjour.destroy();
      resolve();
    }, timeoutMs);

    for (const type of serviceTypes) {
      bonjour.find({ type }, (service) => {
        const candidate = mapBonjourServiceToCandidate(service);

        if (isLikelyDenonDevice(candidate)) {
          candidates.push(candidate);
        }
      });
    }
  });

  return dedupeCandidates(candidates);
}

export async function discoverDenonDevices(
  timeoutMs = 2500,
): Promise<DiscoveryCandidate[]> {
  const [ssdpCandidates, bonjourCandidates] = await Promise.all([
    discoverViaSsdp(timeoutMs),
    discoverViaBonjour(timeoutMs),
  ]);
  return dedupeCandidates([...ssdpCandidates, ...bonjourCandidates]);
}
