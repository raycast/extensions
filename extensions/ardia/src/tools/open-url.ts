import { Tool } from "@raycast/api";
import { call } from "../lib";

type Input = {
  /** URL to open */
  url: string;
  /** Profile id from list-profiles; default profile if omitted */
  profile?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Open URL in Ardia?",
  info: [
    { name: "URL", value: input.url },
    { name: "Profile", value: input.profile ?? "default" },
  ],
});

/** Open a URL in a new Ardia window in a given profile. */
export default async function tool(input: Input) {
  return call("windows.create", { url: input.url, ...(input.profile ? { profile: input.profile } : {}) });
}
