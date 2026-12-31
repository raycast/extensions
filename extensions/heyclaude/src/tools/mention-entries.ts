import { Icon } from "@raycast/api";
import { searchEntryMentions } from "../ai-mentions";

type Input = {
  /** What the user typed after choosing the search, empty for the default list. */
  query: string;
};

type Item = {
  title: string;
  /** Identifies the entry for the extension's resource provider. */
  uri: string;
  description?: string;
  icon?: string;
};

const categoryIcons: Record<string, Icon> = {
  agents: Icon.Person,
  mcp: Icon.Network,
  tools: Icon.AppWindow,
  skills: Icon.Hammer,
  rules: Icon.TextDocument,
  commands: Icon.Terminal,
  hooks: Icon.Bolt,
  guides: Icon.Book,
  collections: Icon.Folder,
  statuslines: Icon.BarChart,
};

/**
 * Searches HeyClaude registry entries for the AI Chat composer's `@` menu.
 */
export default async function (input: Input): Promise<Item[]> {
  return searchEntryMentions({
    query: input.query ?? "",
    iconForCategory: (category) => categoryIcons[category],
  });
}
