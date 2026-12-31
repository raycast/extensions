import { Action, Tool } from "@raycast/api";
import { ardia } from "../lib";

type Input = {
  /** What to do with the group */
  action: "create" | "rename" | "collapse" | "expand" | "ungroup" | "close" | "delete";
  /** Group id or name (not needed for create) */
  group?: string;
  /** Name for create or rename */
  name?: string;
  /** Profile id for create; default profile if omitted */
  profile?: string;
  /** Tab ids to put into a new group */
  tabs?: string[];
  /** URLs to open into a new group */
  urls?: string[];
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  style: input.action === "delete" || input.action === "close" ? Action.Style.Destructive : Action.Style.Regular,
  message: `${input.action} tab group?`,
  info: [
    { name: "Group", value: input.group ?? input.name ?? "new" },
    { name: "Action", value: input.action },
  ],
});

/** Manage an Ardia tab group. close and delete also close the tabs in it. */
export default async function tool(input: Input) {
  const g = input.group ?? "";
  switch (input.action) {
    case "create": {
      const a = ["groups", "create", "--json"];
      if (input.name) a.push("--name", input.name);
      if (input.profile) a.push("--profile", input.profile);
      for (const u of input.urls ?? []) a.push("--url", u);
      a.push(...(input.tabs ?? []));
      return ardia(a);
    }
    case "rename":
      return ardia(["groups", "update", g, "--name", input.name ?? "", "--json"]);
    case "collapse":
      return ardia(["groups", "update", g, "--collapse", "--json"]);
    case "expand":
      return ardia(["groups", "update", g, "--expand", "--json"]);
    default:
      return ardia(["groups", input.action, g, "--json"]);
  }
}
