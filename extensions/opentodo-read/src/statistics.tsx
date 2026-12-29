import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { PreferencesAction } from "./components/common";
import { readApi } from "./connections";
import { statsMarkdown } from "./lib/format";
import { errorMessage } from "./lib/http";

const PERIODS = { "7": "7 Days", "30": "30 Days", "365": "1 Year", all: "All Time" };

export default function Statistics() {
  const [period, setPeriod] = useState<keyof typeof PERIODS>("30");
  const { data, isLoading, error } = usePromise((p: string) => readApi().stats(p), [period]);
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`Statistics: ${PERIODS[period]}`}
      markdown={data ? statsMarkdown(data) : error ? `# Could Not Load\n\n${errorMessage(error)}` : ""}
      metadata={
        data && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Period" text={PERIODS[period]} />
            <Detail.Metadata.Label title="Five Opened" text={`${data.five.opened} of ${data.five.chosen}`} />
            <Detail.Metadata.Label title="In Memory" text={String(data.memory.all)} />
            <Detail.Metadata.Label title="Highlights" text={String(data.memory.highlights)} />
            <Detail.Metadata.Label title="Sources" text={String(data.sources.all)} />
            <Detail.Metadata.Label title="Broken Sources" text={String(data.sources.broken)} />
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          {(Object.keys(PERIODS) as (keyof typeof PERIODS)[]).map((key) => (
            <Action
              key={key}
              title={`Show ${PERIODS[key]}`}
              icon={key === period ? Icon.Check : Icon.Calendar}
              onAction={() => setPeriod(key)}
            />
          ))}
          <PreferencesAction />
        </ActionPanel>
      }
    />
  );
}
