import { getCommandFromVSCode } from "../lib/editor-commands";

type Input = {
  /** Words from the title, category, or ID of the editor command. */
  query: string;
};

export default async function searchEditorCommands({ query }: Input) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) throw new Error("Enter a command to search for.");

  const commands = await getCommandFromVSCode();
  return commands
    .filter(({ command, title, category }) => {
      const text = `${category ?? ""} ${title} ${command}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .slice(0, 20);
}
