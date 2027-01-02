import { ExecutionResult } from "../../types";

export type CssUnit = "px" | "em" | "rem" | "pt";

export interface CssUnitOptions {
  rootFontSize?: number;
  parentFontSize?: number;
}

const CSS_UNIT_REGEX = /(?<![A-Za-z0-9_])([+-]?(?:\d+\.?\d*|\.\d+))(px|em|rem|pt)\b/gi;

function validateFontSize(value: number | undefined, label: string): number {
  const resolved = value ?? 16;
  if (!Number.isFinite(resolved) || resolved <= 0) {
    throw new Error(`${label} must be a positive number.`);
  }
  return resolved;
}

function toPx(value: number, unit: CssUnit, rootFontSize: number, parentFontSize: number): number {
  switch (unit) {
    case "px":
      return value;
    case "rem":
      return value * rootFontSize;
    case "em":
      return value * parentFontSize;
    case "pt":
      return (value * 96) / 72;
  }
}

function fromPx(px: number, targetUnit: CssUnit, rootFontSize: number, parentFontSize: number): number {
  switch (targetUnit) {
    case "px":
      return px;
    case "rem":
      return px / rootFontSize;
    case "em":
      return px / parentFontSize;
    case "pt":
      return (px * 72) / 96;
  }
}

function formatCssNumber(value: number): string {
  const cleaned = Object.is(value, -0) || Math.abs(value) < 1e-12 ? 0 : value;
  const fixed = Number(cleaned.toFixed(4));
  return Object.is(fixed, -0) ? "0" : String(fixed);
}

export function convertCssUnits(input: string, targetUnit: CssUnit, options: CssUnitOptions = {}): ExecutionResult {
  const rootFontSize = validateFontSize(options.rootFontSize, "Root font size");
  const parentFontSize = validateFontSize(options.parentFontSize, "Parent font size");

  let convertedCount = 0;
  const output = input.replace(CSS_UNIT_REGEX, (_full, rawNum: string, rawUnit: string) => {
    const num = Number(rawNum);
    if (!Number.isFinite(num)) {
      return _full;
    }
    const unit = rawUnit.toLowerCase() as CssUnit;
    const px = toPx(num, unit, rootFontSize, parentFontSize);
    const result = fromPx(px, targetUnit, rootFontSize, parentFontSize);
    convertedCount += 1;
    return `${formatCssNumber(result)}${targetUnit}`;
  });

  return {
    output,
    message: `Converted ${convertedCount} CSS value${convertedCount === 1 ? "" : "s"} to ${targetUnit}`,
  };
}
