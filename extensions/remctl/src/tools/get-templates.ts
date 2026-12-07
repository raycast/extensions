import { read } from "../lib/tools";

type Input = {
  /** A template's numeric id, to read its saved reminders. Omit to list every template. */
  templateId?: number;
};

/** Read saved Reminders templates, or one template's contents. */
export default async function tool(input: Input) {
  return input.templateId !== undefined
    ? read(["template-info", "--template-id", String(input.templateId)])
    : read(["templates"]);
}
