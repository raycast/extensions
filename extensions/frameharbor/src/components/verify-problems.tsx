import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import type { VerifyResult } from "../cli/documents";
import { formatCount, oneLine, placeName, shortPath } from "../lib/format";

export function VerifyProblems({ result }: { result: VerifyResult }) {
  return (
    <List navigationTitle="Verification Problems" searchBarPlaceholder="Search files">
      <List.Section title="Not Connected">
        {result.unreachable.map((destination) => (
          <List.Item
            key={destination}
            icon={{ source: Icon.HardDrive, tintColor: Color.Orange }}
            title={placeName(destination)}
            subtitle={shortPath(destination)}
            accessories={[{ text: "Connect it and verify again" }]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Path" content={destination} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <FileSection title="Content Changed" files={result.mismatched} color={Color.Red} canReveal />
      <FileSection title="Missing" files={result.missing} color={Color.Orange} />
    </List>
  );
}

interface FileSectionProps {
  title: string;
  files: VerifyResult["missing"];
  color: Color;
  canReveal?: boolean;
}

function FileSection({ title, files, color, canReveal = false }: FileSectionProps) {
  return (
    <List.Section title={title} subtitle={formatCount(files.length, "file")}>
      {files.map(({ destination, path }) => (
        <List.Item
          key={`${destination}/${path}`}
          icon={{ source: Icon.Document, tintColor: color }}
          title={oneLine(path)}
          accessories={[{ text: placeName(destination) }]}
          actions={
            <ActionPanel>
              {canReveal && <Action.ShowInFinder path={`${destination}/${path}`} />}
              <Action.CopyToClipboard title="Copy Path" content={`${destination}/${path}`} />
            </ActionPanel>
          }
        />
      ))}
    </List.Section>
  );
}
