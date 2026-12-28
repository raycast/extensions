import { heading, orExplain } from "../lib/for-ai";
import { alerts, ask } from "../lib/netfox";
import { ago } from "../lib/text";

type Input = {
  /** How many alerts, from 1 to 200. 20 when left out. */
  limit?: number;
};

/** Netfox's latest alerts, newest first: new devices, ports that opened, risky arrivals. Read-only. */
export default async function tool(input: Input) {
  const limit = input.limit ?? 20;
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error('"limit" is a whole number from 1 to 200.');
  const answer = await orExplain(ask(alerts(limit)));
  return {
    ...heading(answer),
    kept: answer.total,
    keptForDays: answer.keptDays,
    alerts: answer.alerts.map(({ at, ...alert }) => ({
      ...alert,
      at: new Date(at * 1000).toISOString(),
      when: ago(at, answer.asOf),
    })),
  };
}
