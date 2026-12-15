import { ReactNode } from "react";
import type { JsonPath } from "../lib/config-file";
import type { Scope } from "../lib/scope";
import { BUILT_IN_FORMATTERS, BUILT_IN_LSP } from "../lib/suggestions";
import { Editor, EditorKind, humanizeKey } from "../lib/values";
import { ContextView } from "./Context";
import { EntityList } from "./Entities";
import { EntryList } from "./EntryList";
import { FieldList } from "./FieldList";
import { ItemList } from "./ItemList";
import { McpServerList } from "./McpServers";
import { ProviderList } from "./Providers";
import { RuleList } from "./RuleList";
import { ThemeList } from "./Themes";

/** Editor kinds that open their own list rather than a form. */
export const NESTED_KINDS: EditorKind[] = ["fields", "entries", "items", "rules"];

export function isNested(editor: Editor): boolean {
  return NESTED_KINDS.includes(editor.kind);
}

const NAME_SUGGESTIONS: Record<string, string[]> = {
  formatter: BUILT_IN_FORMATTERS,
  lsp: BUILT_IN_LSP,
};

const NOUNS: Record<string, string> = {
  formatter: "Formatter",
  lsp: "Language Server",
  references: "Reference",
  models: "Model",
  plugins: "Plugin",
  skills: "Skill Source",
  variants: "Variant",
};

/** The view a nested setting opens: dedicated screens for well-known settings, generic lists otherwise. */
export function nestedView(
  scope: Scope,
  path: JsonPath,
  editor: Editor,
  title: string,
  onDidChange: () => void,
): ReactNode | undefined {
  const key = String(path[path.length - 1]);
  const noun = NOUNS[key];
  if (scope.fileKind === "opencode") {
    const dotted = path.join(".");
    if (dotted === "mcp.servers") return <McpServerList scope={scope} keys={["mcp"]} onDidChange={onDidChange} />;
    if (dotted === "agents")
      return <EntityList scope={scope} kind="agents" keys={["agents", "agent", "mode"]} onDidChange={onDidChange} />;
    if (dotted === "commands")
      return <EntityList scope={scope} kind="commands" keys={["commands", "command"]} onDidChange={onDidChange} />;
    if (dotted === "providers") {
      return (
        <ProviderList
          scope={scope}
          keys={["providers", "provider", "disabled_providers", "enabled_providers"]}
          onDidChange={onDidChange}
        />
      );
    }
  }
  switch (editor.kind) {
    case "fields":
      return <FieldList scope={scope} title={title} basePath={path} onDidChange={onDidChange} />;
    case "entries":
      return (
        <EntryList
          scope={scope}
          path={path}
          title={title}
          noun={noun}
          nameSuggestions={path.length === 1 ? NAME_SUGGESTIONS[key] : undefined}
          onDidChange={onDidChange}
        />
      );
    case "items":
      return <ItemList scope={scope} path={path} title={title} noun={noun} onDidChange={onDidChange} />;
    case "rules":
      return <RuleList scope={scope} path={path} title={title} onDidChange={onDidChange} />;
    default:
      return undefined;
  }
}

export function nestedTitle(path: JsonPath): string {
  return humanizeKey(String(path[path.length - 1]));
}

/** Dedicated screen for a whole section, when there is one. */
export function sectionView(
  scope: Scope,
  sectionId: string,
  keys: string[],
  onDidChange: () => void,
): ReactNode | undefined {
  if (scope.fileKind === "cli") {
    return sectionId === "appearance" ? <ThemeList scope={scope} keys={keys} onDidChange={onDidChange} /> : undefined;
  }
  switch (sectionId) {
    case "context":
      return <ContextView scope={scope} keys={keys} onDidChange={onDidChange} />;
    case "mcp":
      return <McpServerList scope={scope} keys={keys} onDidChange={onDidChange} />;
    case "providers":
      return <ProviderList scope={scope} keys={keys} onDidChange={onDidChange} />;
    case "agents":
      return <EntityList scope={scope} kind="agents" keys={keys} onDidChange={onDidChange} />;
    case "commands":
      return <EntityList scope={scope} kind="commands" keys={keys} onDidChange={onDidChange} />;
    default:
      return undefined;
  }
}
