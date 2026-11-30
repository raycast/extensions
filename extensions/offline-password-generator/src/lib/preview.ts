import { strengthMeter, type StrengthEstimate } from "./strength";
import { PIN_GUIDANCE } from "./pin";
import { type PasswordResult } from "./types";

export type PreviewModel = {
  passwordText: string;
  strengthText: string;
  entropyText: string;
  guidanceText: string | null;
  hasPassword: boolean;
};

const EMPTY_PASSWORD = "Set a valid configuration to generate a password.";
const EMPTY_VALUE = "—";

export function renderPasswordMarkdown(shown: string): string {
  let longestFence = 0;
  let current = 0;
  for (const character of shown) {
    if (character === "`") {
      current += 1;
      longestFence = Math.max(longestFence, current);
    } else {
      current = 0;
    }
  }
  const fence = "`".repeat(Math.max(3, longestFence + 1));
  return `${fence}\n${shown}\n${fence}\n`;
}

export function buildPreview(
  password: string | null,
  visible: boolean,
  result: PasswordResult | StrengthEstimate | null,
): PreviewModel {
  if (password === null || result === null || password.length === 0) {
    return {
      passwordText: EMPTY_PASSWORD,
      strengthText: EMPTY_VALUE,
      entropyText: EMPTY_VALUE,
      guidanceText: null,
      hasPassword: false,
    };
  }

  const bits = "entropyBits" in result ? result.entropyBits : result.bits;
  const label = "entropyBits" in result ? result.strength : result.label;
  const type = "type" in result ? result.type : "random";
  return {
    passwordText: visible ? password : "•".repeat(password.length),
    strengthText: `${strengthMeter(bits)} ${label}`,
    entropyText: `${bits.toFixed(1)} bits`,
    guidanceText: type === "pin" ? PIN_GUIDANCE : null,
    hasPassword: true,
  };
}
