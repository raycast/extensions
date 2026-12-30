import { getLimits } from "../lib/api";
import { toIsoTime } from "../lib/dates";

type Input = {
  /** ISO 8601 time with a time zone. The remaining posts cover the 24 hours that end then. Defaults to now. */
  targetTime?: string;
};

export default function tool({ targetTime }: Input) {
  return getLimits(targetTime ? toIsoTime(targetTime) : undefined);
}
