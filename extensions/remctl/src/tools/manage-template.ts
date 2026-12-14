import type { Tool } from "@raycast/api";
import { opt } from "../lib/argv";
import { confirmDestructive, confirmWrite, write } from "../lib/tools";

type Input = {
  /** create saves a whole list as a template; apply makes a new list from one; delete removes the template only. */
  action: "create" | "apply" | "delete";
  /** The template's name (for create, the new template's name). */
  template?: string;
  /** A template's numeric id from get-templates. */
  templateId?: number;
  /** For create: the list to save (name). */
  fromList?: string;
  /** For create: keep completed reminders too. */
  includeCompleted?: boolean;
};

export const confirmation: Tool.Confirmation<Input> = async (input) =>
  input.action === "delete"
    ? confirmDestructive(`Delete the template “${input.template ?? input.templateId}”?`, [
        { name: "Note", value: "Lists made from it stay" },
      ])
    : confirmWrite(
        input.action === "create"
          ? `Save “${input.fromList}” as a template?`
          : `Create a list from “${input.template ?? input.templateId}”?`,
      );

/** Save a list as a template, create a new list from a template, or delete a template. */
export default async function tool(input: Input) {
  const target = input.templateId !== undefined ? ["--template-id", String(input.templateId)] : [];
  const name = input.template ? ["--", input.template] : [];
  switch (input.action) {
    case "create":
      if (!input.template || !input.fromList) return { error: "create needs template (the new name) and fromList." };
      return write([
        "template-create",
        ...opt("--from-list", input.fromList),
        ...(input.includeCompleted ? ["--include-completed"] : []),
        "--private",
        "--json",
        ...name,
      ]);
    case "apply":
      return write(["template-apply", ...target, "--private", "--json", ...(target.length ? [] : name)]);
    case "delete":
      return write(["template-delete", ...target, "--private", "--force", "--json", ...(target.length ? [] : name)]);
  }
}
