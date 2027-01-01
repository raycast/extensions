import { Action, ActionPanel, Cache, Detail, Icon } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { conferencePath, fetchJSON } from "./api";
import { Item } from "./types";

const url = "https://ccfddl.com/conference/allacc.json";
const cache = new Cache();
const cacheKey = "ccfddl-acceptance";
const day = 24 * 60 * 60 * 1000;

type Year = { year: number; submitted: number; accepted: number; source?: string };
type History = { conference_key: string; accept_rates: Year[] };

function validHistory(value: unknown): value is History[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((entry) => typeof entry?.conference_key === "string" && Array.isArray(entry.accept_rates))
  );
}

function readHistory() {
  try {
    const saved = JSON.parse(cache.get(cacheKey) ?? "null");
    if (validHistory(saved?.data)) {
      const age = Date.now() - saved.fetchedAt;
      return { data: saved.data as History[], fresh: age >= 0 && age < day };
    }
  } catch {
    // Invalid cached statistics are replaced on the next successful request.
  }
}

async function fetchHistory() {
  const data = await fetchJSON(url);
  if (!validHistory(data)) throw new Error("CCF-DDL returned invalid acceptance statistics.");
  return data;
}

function table(history: History[], item: Item) {
  const series = history.find((entry) => conferencePath(entry.conference_key) === item.path);
  const years = series?.accept_rates
    .filter(
      (row) =>
        Number.isInteger(row?.year) &&
        Number.isInteger(row.submitted) &&
        row.submitted > 0 &&
        Number.isInteger(row.accepted) &&
        row.accepted >= 0 &&
        row.accepted <= row.submitted,
    )
    .sort((a, b) => b.year - a.year);
  if (!years?.length) return "CCF-DDL has no acceptance statistics for this conference.";

  const rows = years.map(({ year, submitted, accepted, source }) => {
    const rate = ((100 * accepted) / submitted).toFixed(1);
    const link =
      typeof source === "string" && /^https?:\/\//i.test(source) && URL.canParse(source)
        ? `[Source](<${new URL(source).href}>)`
        : "—";
    return `| ${year} | ${rate}% | ${submitted.toLocaleString()} | ${accepted.toLocaleString()} | ${link} |`;
  });
  return ["| Year | Acceptance | Submitted | Accepted | Source |", "| --- | ---: | ---: | ---: | --- |", ...rows].join(
    "\n",
  );
}

export function AcceptanceHistory({ item }: { item: Item }) {
  const [saved] = useState(readHistory);
  const { data, isLoading, error, revalidate } = usePromise(fetchHistory, [], {
    execute: !saved?.fresh,
    onData(records) {
      try {
        cache.set(cacheKey, JSON.stringify({ data: records, fetchedAt: Date.now() }));
      } catch {
        void showFailureToast("Could not save acceptance statistics to the Raycast cache.", {
          title: "History loaded but not saved",
        });
      }
    },
    onError(error) {
      void showFailureToast(`View Acceptance History\nGET ${url}\n${error.message}`, {
        title: "Could not refresh acceptance history",
        message: error.message,
      });
    },
  });
  const history = data ?? saved?.data;
  const status = error ? (history ? "Refresh failed. Showing saved statistics." : error.message) : "";
  const content = history ? table(history, item) : isLoading ? "Loading acceptance history…" : "";
  return (
    <Detail
      navigationTitle="Acceptance History"
      isLoading={isLoading}
      markdown={`## ${item.title} · ${item.sub}\n\n${item.description}\n\n${status}\n\n${content}`}
      actions={
        error ? (
          <ActionPanel>
            <Action title="Retry" icon={Icon.RotateClockwise} onAction={revalidate} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
