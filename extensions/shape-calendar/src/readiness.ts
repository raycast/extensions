import { Color } from "@raycast/api";
import { ReadinessBand, TrainingStatus } from "./api/types";

// Labels, colors and copy mirror the Overview page on shapecalendar.com.
export const READINESS_BANDS: Record<
  ReadinessBand,
  { label: string; color: Color; advice: string }
> = {
  prime: {
    label: "Prime",
    color: Color.Blue,
    advice: "Recovered and ready. A good day for the hard session.",
  },
  high: {
    label: "High",
    color: Color.Green,
    advice: "Well recovered. Most sessions are on the table.",
  },
  moderate: {
    label: "Moderate",
    color: Color.Green,
    advice: "Recovered enough to train. Keep it to your usual load.",
  },
  low: {
    label: "Low",
    color: Color.Orange,
    advice: "Recovery is lagging. Steady or easy work today.",
  },
  poor: {
    label: "Poor",
    color: Color.Red,
    advice: "You have not recovered. Rest is the session.",
  },
};

export const READINESS_UNAVAILABLE: Record<
  NonNullable<TrainingStatus["readinessUnavailable"]>,
  string
> = {
  no_body_metrics: "Connect Garmin or Apple Health",
  no_readings_today: "Waiting for today's sleep or HRV reading",
  insufficient_baseline: "Learning your baseline",
};
