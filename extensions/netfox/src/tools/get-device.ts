import { deviceForAI, heading, orExplain } from "../lib/for-ai";
import { ask, deviceDetail } from "../lib/netfox";
import { ago, clean } from "../lib/text";

type Input = {
  /** The device's IP address, or its MAC address. A name works too, or part of one, when only one device has it. */
  device: string;
};

/** The latest events are enough to say what happened to a device. */
const HISTORY = 15;

/** One device in full, by its address: what it is, its open ports, the findings and its history. Read-only. */
export default async function tool(input: Input) {
  const wanted = clean(input.device ?? "", 200);
  if (!wanted) throw new Error('"device" needs an IP address, a MAC address or a name.');
  const answer = await orExplain(ask(deviceDetail(wanted)));
  const { asOf, device } = answer;
  const age = (time: number | null) => (time === null ? null : ago(time, asOf));
  return {
    ...heading(answer),
    device: { ...deviceForAI(device, asOf), ipv6: device.ipv6, mac: device.mac },
    nameOnTheNetwork: answer.hostname,
    worksAs: answer.roles,
    connections: answer.connections.map(({ lastSeen, ...connection }) => ({
      ...connection,
      lastSeen: age(lastSeen),
    })),
    openPorts:
      answer.ports?.map(({ port, name, service, readAt, reads }) => ({
        port,
        name,
        service,
        foundOpen: age(readAt),
        // read at its own time, and kept while Netfox is open: it can be older than the port's reading
        whatItSaid: reads.map((read) => ({
          over: read.from,
          said: Object.fromEntries(read.facts),
          read: age(read.readAt),
        })),
      })) ?? null,
    findings: answer.findings,
    acceptedByTheUser: answer.accepted.map(({ title }) => title),
    history: answer.history?.slice(0, HISTORY).map(({ at, ...event }) => ({ when: ago(at, asOf), ...event })) ?? null,
  };
}
