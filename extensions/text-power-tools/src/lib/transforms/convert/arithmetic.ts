import { ExecutionResult } from "../../types";

export type ArithmeticScope = "whole" | "eachLine";

export interface ArithmeticOptions {
  scope?: ArithmeticScope;
  appendResult?: boolean;
}

type Token =
  | { type: "number"; value: number }
  | { type: "ident"; value: string }
  | { type: "op"; value: "+" | "-" | "*" | "/" | "%" | "^" }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i += 1;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i += 1;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      i += 1;
      continue;
    }
    if (ch === "*" && expr[i + 1] === "*") {
      tokens.push({ type: "op", value: "^" });
      i += 2;
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "%" || ch === "^") {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }
    const numMatch = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(expr.slice(i));
    if (numMatch) {
      const value = Number(numMatch[0]);
      if (!Number.isFinite(value)) {
        throw new Error(`Invalid number: "${numMatch[0]}".`);
      }
      tokens.push({ type: "number", value });
      i += numMatch[0].length;
      continue;
    }
    const identMatch = /^[A-Za-z_][A-Za-z0-9_]*/.exec(expr.slice(i));
    if (identMatch) {
      tokens.push({ type: "ident", value: identMatch[0].toLowerCase() });
      i += identMatch[0].length;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in expression "${expr}".`);
  }

  return tokens;
}

function callFunction(name: string, args: number[]): number {
  const requireArity = (expected: number) => {
    if (args.length !== expected) {
      throw new Error(
        `Function "${name}" expects ${expected} argument${expected === 1 ? "" : "s"}, got ${args.length}.`,
      );
    }
  };
  switch (name) {
    case "sqrt":
      requireArity(1);
      if (args[0] < 0) throw new Error("sqrt() argument must be non-negative.");
      return Math.sqrt(args[0]);
    case "abs":
      requireArity(1);
      return Math.abs(args[0]);
    case "round":
      requireArity(1);
      return Math.round(args[0]);
    case "floor":
      requireArity(1);
      return Math.floor(args[0]);
    case "ceil":
      requireArity(1);
      return Math.ceil(args[0]);
    case "pow":
      requireArity(2);
      return Math.pow(args[0], args[1]);
    case "min":
      if (args.length === 0) throw new Error('Function "min" requires at least 1 argument.');
      return Math.min(...args);
    case "max":
      if (args.length === 0) throw new Error('Function "max" requires at least 1 argument.');
      return Math.max(...args);
    default:
      throw new Error(`Unknown function "${name}".`);
  }
}

function evaluateExpression(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Expression cannot be empty.");
  }
  const tokens = tokenize(trimmed);
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => tokens[pos++];

  const parseAdditive = (): number => {
    let left = parseMultiplicative();
    while (true) {
      const tok = peek();
      if (tok?.type === "op" && (tok.value === "+" || tok.value === "-")) {
        consume();
        const right = parseMultiplicative();
        left = tok.value === "+" ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseMultiplicative = (): number => {
    let left = parseUnary();
    while (true) {
      const tok = peek();
      if (tok?.type === "op" && (tok.value === "*" || tok.value === "/" || tok.value === "%")) {
        consume();
        const right = parseUnary();
        if (tok.value === "*") {
          left = left * right;
        } else if (tok.value === "/") {
          if (right === 0) throw new Error("Division by zero.");
          left = left / right;
        } else {
          if (right === 0) throw new Error("Modulo by zero.");
          left = left % right;
        }
      } else {
        break;
      }
    }
    return left;
  };

  const parseUnary = (): number => {
    const tok = peek();
    if (tok?.type === "op" && (tok.value === "+" || tok.value === "-")) {
      consume();
      const val = parseUnary();
      return tok.value === "-" ? -val : val;
    }
    return parsePower();
  };

  const parsePower = (): number => {
    const base = parsePrimary();
    const tok = peek();
    if (tok?.type === "op" && tok.value === "^") {
      consume();
      const exponent = parseUnary();
      return Math.pow(base, exponent);
    }
    return base;
  };

  const parsePrimary = (): number => {
    const tok = peek();
    if (!tok) {
      throw new Error("Unexpected end of expression.");
    }
    if (tok.type === "number") {
      consume();
      return tok.value;
    }
    if (tok.type === "ident") {
      consume();
      if (peek()?.type === "lparen") {
        consume();
        const args: number[] = [];
        if (peek()?.type !== "rparen") {
          args.push(parseAdditive());
          while (peek()?.type === "comma") {
            consume();
            args.push(parseAdditive());
          }
        }
        if (peek()?.type !== "rparen") {
          throw new Error(`Missing closing parenthesis for function "${tok.value}".`);
        }
        consume();
        return callFunction(tok.value, args);
      }
      if (tok.value === "pi") return Math.PI;
      if (tok.value === "e") return Math.E;
      throw new Error(`Unknown identifier "${tok.value}".`);
    }
    if (tok.type === "lparen") {
      consume();
      const value = parseAdditive();
      if (peek()?.type !== "rparen") {
        throw new Error("Missing closing parenthesis.");
      }
      consume();
      return value;
    }
    throw new Error(`Unexpected token in expression "${trimmed}".`);
  };

  const result = parseAdditive();
  if (pos !== tokens.length) {
    throw new Error(`Unexpected trailing token in expression "${trimmed}".`);
  }
  if (!Number.isFinite(result)) {
    throw new Error("Expression result is not finite.");
  }
  return result;
}

function formatResult(value: number): string {
  if (Object.is(value, -0) || Math.abs(value) === 0) {
    return "0";
  }
  if (Number.isInteger(value) && Math.abs(value) < 1e15) {
    return String(value);
  }
  const normalized = Number(value.toPrecision(12));
  return Object.is(normalized, -0) ? "0" : String(normalized);
}

export function calculateArithmetic(input: string, options: ArithmeticOptions = {}): ExecutionResult {
  const scope: ArithmeticScope = options.scope === "eachLine" ? "eachLine" : "whole";
  const appendResult = options.appendResult === true;

  if (scope === "eachLine") {
    const parts = input.split(/(\r?\n)/);
    let evaluatedCount = 0;
    for (let i = 0; i < parts.length; i += 2) {
      const line = parts[i];
      if (line.trim() === "") {
        continue;
      }
      const value = formatResult(evaluateExpression(line));
      parts[i] = appendResult ? `${line} = ${value}` : value;
      evaluatedCount += 1;
    }
    return {
      output: parts.join(""),
      message: `Calculated ${evaluatedCount} expression${evaluatedCount === 1 ? "" : "s"}`,
    };
  }

  const value = formatResult(evaluateExpression(input));
  return {
    output: appendResult ? `${input.trim()} = ${value}` : value,
    message: "Calculated 1 expression",
  };
}
