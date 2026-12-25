import { Action, ActionPanel, Detail } from "@raycast/api";
import { madeFor } from "./compat";
import { KIND_TITLES, Kind, Metadata } from "./jar";
import { safeMarkdown } from "./markdown";

interface Props {
  title: string;
  path: string;
  kinds: Kind[];
  contents: Metadata & { problem?: string };
  place?: string;
  hash?: string;
}

export function FileDetails({ title, path, kinds, contents, place, hash }: Props) {
  const rows = [
    ["Type", kinds.map((k) => KIND_TITLES[k]).join(" or ") || "Unknown"],
    ["Version", contents.version],
    ["Made for", madeFor(contents) || "Not stated"],
    ["Mod ID", contents.ids.join(", ")],
    ["Installed", place],
    ["File", path],
    ["SHA-1", hash],
  ].filter((row): row is [string, string] => !!row[1]);
  return (
    <Detail
      navigationTitle={title}
      markdown={`# ${safeMarkdown(title)}${contents.problem ? `\n\n${safeMarkdown(contents.problem)}.` : ""}`}
      metadata={
        <Detail.Metadata>
          {rows.map(([name, text]) => (
            <Detail.Metadata.Label key={name} title={name} text={text} />
          ))}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.ShowInFinder path={path} />
          <Action.CopyToClipboard title="Copy Details" content={rows.map((r) => r.join(": ")).join("\n")} />
        </ActionPanel>
      }
    />
  );
}
