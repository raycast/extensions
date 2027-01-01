import { Tool } from "@raycast/api";
import { ardia, call } from "../lib";

type Input = {
  /** Method name from ardia methods, e.g. "tabs.list" or "extensions.setPinned". Use "methods" to list all with schemas */
  method: string;
  /** JSON object of parameters as a string; "{}" if none */
  params?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  if (input.method === "methods") return undefined;
  const all = JSON.parse(await ardia(["methods", "--json"])) as { name: string; mutates: boolean }[];
  const m = all.find((x) => x.name === input.method);
  if (m && !m.mutates) return undefined;
  return { message: `Call ${input.method}?`, info: [{ name: "Params", value: input.params ?? "{}" }] };
};

/** Call any Ardia control-socket method. Reads run directly; methods that change state ask for confirmation. */
export default async function tool(input: Input) {
  if (input.method === "methods") return JSON.parse(await ardia(["methods", "--json"]));
  return call(input.method, input.params ? JSON.parse(input.params) : {});
}
