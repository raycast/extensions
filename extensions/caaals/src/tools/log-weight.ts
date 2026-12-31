import { Tool } from "@raycast/api";
import { getProfile, logWeight } from "../api";
import { KG_PER_LB } from "../utils";

type Input = {
  /** The weight, as a number. */
  weight: number;
  /** The unit the user meant: "kg" or "lb". Ask when it isn't clear. */
  unit: "kg" | "lb";
  /** Body fat in percent. Only when the user gave a number. */
  bodyFatPercent?: number;
};

function toKg(input: Input): number {
  const kg = input.unit === "lb" ? input.weight * KG_PER_LB : input.weight;
  return Math.round(kg * 10) / 10;
}

/**
 * Records today's weigh-in in Caaals. A day holds one weigh-in, so this
 * replaces an earlier one from today. Returns the weigh-in as saved, in kg.
 */
export default async function logWeightTool(input: Input) {
  if (input.unit !== "kg" && input.unit !== "lb") throw new Error('The unit is "kg" or "lb".');
  const weightKg = toKg(input);
  if (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 500) {
    throw new Error("That weight is outside what Caaals takes (20 to 500 kg).");
  }
  const bodyFat = input.bodyFatPercent;
  if (bodyFat != null && (bodyFat < 3 || bodyFat > 70)) throw new Error("Body fat is between 3 and 70 percent.");

  const [{ entry }, profile] = await Promise.all([
    logWeight({ weightKg, bodyFatPct: bodyFat }),
    getProfile().catch(() => null),
  ]);
  return {
    saved: {
      weight_kg: entry.weightKg,
      body_fat_percent: entry.bodyFatPct ?? null,
      date: entry.loggedDate,
    },
    preferred_units: profile?.unitSystem ?? null,
  };
}

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Log this weigh-in to Caaals? If you already weighed in today, this replaces it.",
  info: [
    { name: "Weight", value: `${input.weight} ${input.unit}` },
    ...(input.bodyFatPercent != null ? [{ name: "Body Fat", value: `${input.bodyFatPercent}%` }] : []),
  ],
});
