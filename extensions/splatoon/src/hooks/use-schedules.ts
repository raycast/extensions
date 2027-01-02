import { useCachedPromise, withCache } from "@raycast/utils";
import { REVALIDATE_INTERVAL } from "../constants";
import type { Schedule } from "../types/schedules";
import { getUserAgent } from "../utils/get-user-agent";

type ScheduleParser = (response: Response) => Promise<Schedule[]>;

const fetchSchedules = withCache(
  async (url: string, parse: ScheduleParser) => {
    const response = await fetch(url, {
      headers: { "User-Agent": getUserAgent() },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`Could not load schedules (HTTP ${response.status})`);
    return parse(response);
  },
  { maxAge: REVALIDATE_INTERVAL },
);

export function useSchedules(url: string, parse: ScheduleParser) {
  return useCachedPromise(fetchSchedules, [url, parse]);
}
