import type { WorkflowInput } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");

export function baseVariables(now: Date = new Date()): Record<string, string> {
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}.${pad(now.getMinutes())}`,
    year: String(now.getFullYear()),
    month: pad(now.getMonth() + 1),
  };
}

/** Replaces {input.key}, {date}, {time}, {year} and {month}; other placeholders are left for the step itself. */
export function expandVariables(text: string, inputs: Record<string, string>, now: Date = new Date()): string {
  const base = baseVariables(now);
  return text.replace(/\{(input\.[A-Za-z0-9_-]+|date|time|year|month)\}/g, (whole, key: string) => {
    if (key.startsWith("input.")) return inputs[key.slice(6)] ?? whole;
    return base[key] ?? whole;
  });
}

export function referencedInputs(text: string): string[] {
  return [...text.matchAll(/\{input\.([A-Za-z0-9_-]+)\}/g)].map((m) => m[1]);
}

export function defaultInputValues(inputs: WorkflowInput[]): Record<string, string> {
  return Object.fromEntries(inputs.map((i) => [i.key, i.defaultValue]));
}
