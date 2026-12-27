import { askForModel } from "../lib/ask";
import { TOOLS } from "../lib/client";

type Input = {
  /** Name of the tool as list-member-tools gives it, for example "madrid_refusals". */
  name: string;
  /** Fields of the tool as a JSON object, for example {"office": "US", "class": 9}. {} if there is nothing to set. */
  arguments_json: string;
};

function parse(text: string): object | undefined {
  try {
    const value: unknown = JSON.parse(text || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Runs one of the 28 IPRwise tools that need the user's API key. Call list-member-tools first for names and fields. */
export default async function tool({ name, arguments_json }: Input) {
  if (!TOOLS.some((t) => t.name === name)) {
    return `There is no IPRwise tool called ${name}. Call list-member-tools for the names, then try again.`;
  }
  const input = parse(arguments_json);
  if (!input) return 'arguments_json is not a JSON object. Write it like {"office": "US"}, then try again.';
  return askForModel(name, input);
}
