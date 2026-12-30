import { ExecutionResult } from "../../types";

export type ScientificDirection = "toDecimal" | "toScientific" | "toEngineering";

const MAX_EXPONENT = 100_000;

function roundDigitString(digits: string, precision: number): { digits: string; carry: boolean } {
  if (digits.length <= precision) {
    return { digits, carry: false };
  }
  const kept = digits.slice(0, precision).split("").map(Number);
  const nextDigit = Number(digits[precision]);
  let carry = nextDigit >= 5;
  for (let i = kept.length - 1; i >= 0 && carry; i--) {
    const sum = kept[i] + 1;
    if (sum === 10) {
      kept[i] = 0;
    } else {
      kept[i] = sum;
      carry = false;
    }
  }
  if (carry) {
    return { digits: `1${"0".repeat(precision - 1)}`, carry: true };
  }
  return { digits: kept.join(""), carry: false };
}

function parseDecimalComponents(token: string): {
  sign: string;
  digits: string;
  exponent: number;
  isZero: boolean;
} | null {
  const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(token);
  if (!match) {
    return null;
  }
  const sign = match[1] === "-" ? "-" : "";
  const intPart = match[2];
  const fracPart = match[3] ?? "";
  const expPart = match[4] ? Number(match[4]) : 0;
  if (!Number.isSafeInteger(expPart) || Math.abs(expPart) > MAX_EXPONENT) {
    throw new Error(`Exponent out of supported range (±${MAX_EXPONENT}).`);
  }

  const combined = intPart + fracPart;
  const firstNonZero = combined.search(/[1-9]/);
  if (firstNonZero === -1) {
    return { sign: "", digits: "0", exponent: 0, isZero: true };
  }

  const stripped = combined.slice(firstNonZero);
  const decimalPosition = intPart.length + expPart - firstNonZero;
  return { sign, digits: stripped, exponent: decimalPosition, isZero: false };
}

function scientificToDecimalString(token: string, precision?: number): string {
  const parsed = parseDecimalComponents(token);
  if (!parsed) {
    return token;
  }
  if (parsed.isZero) {
    return "0";
  }

  let { digits, exponent: dotPos } = parsed;
  if (precision !== undefined) {
    const rounded = roundDigitString(digits, precision);
    digits = rounded.digits;
    if (rounded.carry) {
      dotPos += 1;
    }
  }

  if (Math.abs(dotPos) > MAX_EXPONENT) {
    throw new Error(`Expanded decimal exceeds maximum length (${MAX_EXPONENT} digits).`);
  }

  let result: string;
  if (dotPos <= 0) {
    result = `0.${"0".repeat(-dotPos)}${digits}`.replace(/\.?0+$/, "");
  } else if (dotPos >= digits.length) {
    result = `${digits}${"0".repeat(dotPos - digits.length)}`;
  } else {
    result = `${digits.slice(0, dotPos)}.${digits.slice(dotPos)}`.replace(/\.?0+$/, "");
  }

  return `${parsed.sign}${result}`;
}

function decimalToScientificString(token: string, precision?: number): string {
  const parsed = parseDecimalComponents(token);
  if (!parsed) {
    return token;
  }
  if (parsed.isZero) {
    if (precision !== undefined && precision > 1) {
      return `0.${"0".repeat(precision - 1)}e+0`;
    }
    return "0e+0";
  }

  let { digits } = parsed;
  let sciExp = parsed.exponent - 1;

  if (precision !== undefined) {
    const rounded = roundDigitString(digits, precision);
    digits = rounded.digits.padEnd(precision, "0");
    if (rounded.carry) {
      sciExp += 1;
    }
  } else {
    digits = digits.replace(/0+$/, "");
  }

  const mantissa = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits;
  const expSign = sciExp >= 0 ? "+" : "";
  return `${parsed.sign}${mantissa}e${expSign}${sciExp}`;
}

function decimalToEngineeringString(token: string, precision?: number): string {
  const parsed = parseDecimalComponents(token);
  if (!parsed) {
    return token;
  }
  if (parsed.isZero) {
    if (precision !== undefined && precision > 1) {
      return `0.${"0".repeat(precision - 1)}e0`;
    }
    return "0e0";
  }

  let { digits, exponent: dotPos } = parsed;
  if (precision !== undefined) {
    const rounded = roundDigitString(digits, precision);
    digits = rounded.digits;
    if (rounded.carry) {
      dotPos += 1;
    }
    const engExp = Math.floor((dotPos - 1) / 3) * 3;
    const intDigits = dotPos - engExp;
    digits = digits.padEnd(Math.max(precision, intDigits), "0");
    const mantissa = digits.length > intDigits ? `${digits.slice(0, intDigits)}.${digits.slice(intDigits)}` : digits;
    return `${parsed.sign}${mantissa}e${engExp}`;
  }

  const engExp = Math.floor((dotPos - 1) / 3) * 3;
  const intDigits = dotPos - engExp;
  digits = digits.replace(/0+$/, "").padEnd(intDigits, "0");
  const mantissa = digits.length > intDigits ? `${digits.slice(0, intDigits)}.${digits.slice(intDigits)}` : digits;
  return `${parsed.sign}${mantissa}e${engExp}`;
}

const SCIENTIFIC_TOKEN_REGEX = /(?<![\w.])(?:(?<![\w.)])[+-])?\d+(?:\.\d+)?[eE][+-]?\d+(?![\w.])/g;
const DECIMAL_OR_SCI_TOKEN_REGEX = /(?<![\w.])(?:(?<![\w.)])[+-])?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\w.])/g;

export function convertScientific(input: string, direction: ScientificDirection, precision?: number): ExecutionResult {
  if (precision !== undefined && (!Number.isInteger(precision) || precision < 1 || precision > 100)) {
    throw new Error("Precision must be an integer between 1 and 100.");
  }

  const output =
    direction === "toDecimal"
      ? input.replace(SCIENTIFIC_TOKEN_REGEX, (token) => scientificToDecimalString(token, precision))
      : direction === "toEngineering"
        ? input.replace(DECIMAL_OR_SCI_TOKEN_REGEX, (token) => decimalToEngineeringString(token, precision))
        : input.replace(DECIMAL_OR_SCI_TOKEN_REGEX, (token) => decimalToScientificString(token, precision));

  return { output };
}
