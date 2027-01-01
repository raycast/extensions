import { Action, ActionPanel, Color, Icon, Keyboard } from "@raycast/api";
import { octicon } from "@/lib/icons";
import {
  type QualifierKey,
  getQualifier,
  hasAnyQualifier,
  setOwner,
  setQualifier,
  stripQualifiers,
} from "@/lib/search-query";

const LANGUAGES = [
  "C",
  "C#",
  "C++",
  "CSS",
  "Dart",
  "Elixir",
  "Go",
  "Haskell",
  "HTML",
  "Java",
  "JavaScript",
  "Jupyter Notebook",
  "Kotlin",
  "Lua",
  "Objective-C",
  "PHP",
  "Python",
  "Ruby",
  "Rust",
  "Scala",
  "Shell",
  "Swift",
  "TypeScript",
  "Vue",
  "Zig",
];

const STAR_THRESHOLDS = ["10", "100", "1000", "10000"];

const FORKS = [
  { title: "Include Forks", value: "true" },
  { title: "Only Forks", value: "only" },
];

export interface OwnerChoices {
  login?: string;
  organizations: string[];
  isLoading: boolean;
  error?: Error;
  onOpen: () => void;
  onRetry: () => void;
}

function checkmark(active: boolean) {
  return active ? Icon.Checkmark : undefined;
}

/**
 * Filters write GitHub search qualifiers into the search bar, so a picked filter and a typed one
 * are the same thing: the user sees, edits and deletes it like any other text.
 */
export function FilterActions(props: {
  searchText: string;
  /** The query GitHub is actually sent, preferences included; checkmarks describe this. */
  effectiveQuery: string;
  /** The qualifiers preferences alone add; a reset returns to these, so it is labeled accordingly. */
  defaultsQuery: string;
  onSearchTextChange: (text: string) => void;
  owners: OwnerChoices;
}) {
  const { searchText, onSearchTextChange, owners } = props;

  const apply = (key: QualifierKey, value: string | undefined) =>
    onSearchTextChange(setQualifier(searchText, key, value));
  const current = (key: QualifierKey) => getQualifier(props.effectiveQuery, key);
  // A reset removes the typed qualifier. When a preference sets the same filter, that preference then
  // applies again, so the reset is titled "Use Preference" rather than promising "Any".
  const typed = (key: QualifierKey) => getQualifier(searchText, key);
  const preferred = (...keys: QualifierKey[]) => keys.some((key) => getQualifier(props.defaultsQuery, key));
  const resetTitle = (any: string, ...keys: QualifierKey[]) => (preferred(...keys) ? "Use Preference" : any);
  const language = current("language")?.toLowerCase();
  const user = current("user");
  const org = current("org");

  return (
    <ActionPanel.Section title="Filters">
      <ActionPanel.Submenu
        title="Language"
        icon={octicon("code")}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "l" },
          Windows: { modifiers: ["ctrl", "shift"], key: "l" },
        }}
      >
        <Action
          title={resetTitle("Any Language", "language")}
          icon={checkmark(!typed("language"))}
          onAction={() => apply("language", undefined)}
        />
        {LANGUAGES.map((name) => (
          <Action
            key={name}
            title={name}
            icon={checkmark(language === name.toLowerCase())}
            onAction={() => apply("language", name)}
          />
        ))}
      </ActionPanel.Submenu>
      <ActionPanel.Submenu
        title="Owner"
        icon={octicon("organization")}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "u" },
          Windows: { modifiers: ["ctrl", "shift"], key: "u" },
        }}
        isLoading={owners.isLoading}
        onOpen={owners.onOpen}
      >
        <Action
          title={resetTitle("Any Owner", "user", "org")}
          icon={checkmark(!typed("user") && !typed("org"))}
          onAction={() => onSearchTextChange(setOwner(searchText, undefined))}
        />
        <Action
          title={owners.login ? `Me (${owners.login})` : "Me"}
          icon={checkmark(user === "@me" || (!!owners.login && user === owners.login))}
          onAction={() => onSearchTextChange(setOwner(searchText, { key: "user", login: "@me" }))}
        />
        {owners.error && (
          <Action
            title="Retry Loading Organizations"
            icon={{ source: Icon.Warning, tintColor: Color.Red }}
            onAction={owners.onRetry}
          />
        )}
        {owners.organizations.map((login) => (
          <Action
            key={login}
            title={login}
            icon={checkmark(org?.toLowerCase() === login.toLowerCase())}
            onAction={() => onSearchTextChange(setOwner(searchText, { key: "org", login }))}
          />
        ))}
      </ActionPanel.Submenu>
      <ActionPanel.Submenu
        title="Stars"
        icon={octicon("star")}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "t" },
          Windows: { modifiers: ["ctrl", "shift"], key: "t" },
        }}
      >
        <Action
          title={resetTitle("Any Number of Stars", "stars")}
          icon={checkmark(!typed("stars"))}
          onAction={() => apply("stars", undefined)}
        />
        {STAR_THRESHOLDS.map((threshold) => (
          <Action
            key={threshold}
            title={`More Than ${Number(threshold).toLocaleString()}`}
            icon={checkmark(current("stars") === `>${threshold}`)}
            onAction={() => apply("stars", `>${threshold}`)}
          />
        ))}
      </ActionPanel.Submenu>
      <ActionPanel.Submenu
        title="Forks"
        icon={octicon("repo-forked")}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "f" },
          Windows: { modifiers: ["ctrl", "shift"], key: "f" },
        }}
      >
        <Action
          title="Exclude Forks"
          icon={checkmark(!current("fork") || current("fork") === "false")}
          onAction={() => apply("fork", "false")}
        />
        {FORKS.map((fork) => (
          <Action
            key={fork.value}
            title={fork.title}
            icon={checkmark(current("fork") === fork.value)}
            onAction={() => apply("fork", fork.value)}
          />
        ))}
      </ActionPanel.Submenu>
      {hasAnyQualifier(searchText) && (
        <Action
          title="Clear Filters"
          icon={octicon("x-circle")}
          shortcut={Keyboard.Shortcut.Common.RemoveAll}
          onAction={() => onSearchTextChange(stripQualifiers(searchText))}
        />
      )}
    </ActionPanel.Section>
  );
}
