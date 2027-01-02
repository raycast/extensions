import { ExecutionResult } from "../../types";

export type RoundMode = "round" | "floor" | "ceil" | "trunc" | "fixed" | "sigFigs";

function formatRoundedNumber(value: number, decimals: number, mode: RoundMode): string {
  if (!Number.isFinite(value)) {
    return String(value);
  }
  const normalized = Object.is(value, -0) ? 0 : value;

  if (mode === "sigFigs") {
    return normalized.toPrecision(decimals);
  }

  if (mode === "fixed") {
    const fixed = normalized.toFixed(decimals);
    return Number(fixed) === 0 ? (0).toFixed(decimals) : fixed;
  }

  const scaled = Number(`${normalized}e${decimals}`);
  let roundedScaled: number;
  if (Number.isFinite(scaled)) {
    switch (mode) {
      case "floor":
        roundedScaled = Math.floor(scaled);
        break;
      case "ceil":
        roundedScaled = Math.ceil(scaled);
        break;
      case "trunc":
        roundedScaled = Math.trunc(scaled);
        break;
      case "round":
      default:
        roundedScaled = Math.round(scaled);
        break;
    }
  } else {
    const factor = 10 ** decimals;
    const alt = normalized * factor;
    switch (mode) {
      case "floor":
        roundedScaled = Math.floor(alt);
        break;
      case "ceil":
        roundedScaled = Math.ceil(alt);
        break;
      case "trunc":
        roundedScaled = Math.trunc(alt);
        break;
      case "round":
      default:
        roundedScaled = Math.round(alt);
        break;
    }
  }

  const result = decimals === 0 ? roundedScaled : Number(`${roundedScaled}e-${decimals}`);
  const clean = Object.is(result, -0) || result === 0 ? 0 : result;
  if (decimals === 0) {
    return clean.toString(10);
  }
  if (Math.abs(clean) >= 1e21) {
    return clean.toString(10);
  }
  return clean
    .toFixed(decimals)
    .replace(/(\.\d*?[1-9])0+$/, "$1")
    .replace(/\.0+$/, "");
}

const FLOAT_TOKEN_REGEX = /(?<![\w.])(?:(?<![\w.)])-)?\d+(?:\.\d+)?(?![\w.])/g;

export function roundFloats(input: string, decimals: number, mode: RoundMode): ExecutionResult {
  if (mode === "sigFigs") {
    if (!Number.isInteger(decimals) || decimals < 1 || decimals > 100) {
      throw new Error("Significant figures must be an integer between 1 and 100.");
    }
  } else if (!Number.isInteger(decimals) || decimals < 0 || decimals > 100) {
    throw new Error("Decimals must be an integer between 0 and 100.");
  }
  const output = input.replace(FLOAT_TOKEN_REGEX, (token) => {
    const value = Number(token);
    if (!Number.isFinite(value)) {
      return token;
    }
    return formatRoundedNumber(value, decimals, mode);
  });
  return { output };
}
