import type { NumberArithmetic } from "../../transforms/convert/shared";

export const ARITHMETIC_OPTIONS = [
  { title: "Arbitrary precision", value: "arbitrary" },
  { title: "8-bit", value: "8" },
  { title: "16-bit", value: "16" },
  { title: "32-bit", value: "32" },
  { title: "64-bit", value: "64" },
];

export function parseArithmetic(raw: string | undefined): NumberArithmetic | undefined {
  if (raw === "8" || raw === "16" || raw === "32" || raw === "64") {
    return Number(raw) as NumberArithmetic;
  }
  return undefined;
}
