import { z } from "zod";

export const TimeframeSchema = z.enum(["1m", "5m", "1h", "24h"]);
export type Timeframe = z.infer<typeof TimeframeSchema>;

export const minute = 60_000;
export const windows = {
  "1h": { span: 60 * minute, step: minute },
  "1m": { span: minute, step: 1000 },
  "5m": { span: 5 * minute, step: 5000 },
  "24h": { span: 1440 * minute, step: 15 * minute },
};
