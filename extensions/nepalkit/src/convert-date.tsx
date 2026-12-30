import { Action, ActionPanel, Icon, List } from "@raycast/api";
import type { LaunchProps } from "@raycast/api";
import { FIRST_YEAR, isProvisional, LAST_YEAR } from "nepalkit";
import { useState } from "react";
import { convert, formatInNepali } from "./dates.ts";
import { OpenInNepalKit, useNepalKit } from "./open-in-nepalkit.tsx";

export default function ConvertDate(props: LaunchProps<{ arguments: Arguments.ConvertDate }>) {
  const [text, setText] = useState(props.fallbackText ?? props.arguments.date ?? "");
  const app = useNepalKit();
  const isEmpty = text.trim() === "";
  const conversions = convert(isEmpty ? "today" : text);

  return (
    <List
      filtering={false}
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder="1 Magh, 15 Jan 2027, 2083-10-01 or tomorrow"
    >
      <List.EmptyView
        icon={Icon.Calendar}
        title="No Matching Date"
        description={`Try 1 Magh, 15 Jan 2027 or tomorrow. Years run from ${FIRST_YEAR} to ${LAST_YEAR} BS.`}
      />
      <List.Section title={isEmpty ? "Today in Nepal" : "Result"}>
        {conversions.map(({ to, bikramSambat, source, result, numeric }) => (
          <List.Item
            key={to}
            icon={Icon.Calendar}
            title={result}
            subtitle={`from ${source}`}
            accessories={[
              ...(isProvisional(bikramSambat.year)
                ? [{ tag: "Projected", tooltip: `The official ${bikramSambat.year} BS calendar isn't published yet` }]
                : []),
              { text: to },
            ]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Date" content={result} />
                <Action.Paste title="Paste Date" content={result} />
                <Action.CopyToClipboard title="Copy as Numbers" content={numeric} />
                {to === "Bikram Sambat" && (
                  <Action.CopyToClipboard title="Copy in Nepali Script" content={formatInNepali(bikramSambat)} />
                )}
                <OpenInNepalKit app={app} date={bikramSambat} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
