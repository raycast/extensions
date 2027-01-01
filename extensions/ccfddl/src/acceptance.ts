import { Cache } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { conferencePath, fetchJSON } from "./api";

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

async function fetchHistory(manual: boolean) {
  const data = await fetchJSON(url, manual);
  if (!validHistory(data)) throw new Error("CCF-DDL returned invalid acceptance statistics.");
  return data;
}

function acceptanceRing(ratio: number) {
  const circumference = 2 * Math.PI * 8;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#10B981" stroke-width="3">
    <circle cx="10" cy="10" r="8" opacity=".22"/>
    <circle cx="10" cy="10" r="8" transform="rotate(-90 10 10)" stroke-dasharray="${ratio * circumference} ${circumference}"/>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

function formatYears(records: Year[]) {
  const years = records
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
  return years.map(({ year, submitted, accepted, source }) => ({
    year: String(year),
    counts: `${accepted.toLocaleString()} / ${submitted.toLocaleString()}`,
    rate: `${((100 * accepted) / submitted).toFixed(1)}%`,
    ring: acceptanceRing(accepted / submitted),
    source: typeof source === "string" && /^https?:\/\//i.test(source) && URL.canParse(source) ? source : undefined,
  }));
}

export type AcceptanceHistory = { years: ReturnType<typeof formatYears>; status: string };

export function useAcceptanceHistory() {
  const [manual, setManual] = useState(false);
  const [saved, setSaved] = useState(readHistory);
  const [notice, setNotice] = useState("");
  const { isLoading, revalidate } = usePromise(fetchHistory, [manual], {
    execute: manual || !saved?.fresh,
    onData(records) {
      setSaved({ data: records, fresh: true });
      setNotice("");
      try {
        cache.set(cacheKey, JSON.stringify({ data: records, fetchedAt: Date.now() }));
      } catch {
        setNotice("Raycast could not save these statistics.");
      }
    },
    onError(error) {
      const fallback = saved ? "Showing saved statistics. " : "";
      setNotice(`${fallback}Press ⌘R to retry. ${error.message}`);
    },
  });
  const byConference = useMemo(
    () => new Map(saved?.data.map((entry) => [conferencePath(entry.conference_key), formatYears(entry.accept_rates)])),
    [saved],
  );

  function historyFor(path: string): AcceptanceHistory {
    const status = isLoading ? (saved ? "Refreshing saved statistics…" : "Loading acceptance history…") : notice;
    return { years: byConference.get(path) ?? [], status };
  }

  function refreshHistory() {
    if (isLoading) return;
    if (manual) return revalidate();
    setManual(true);
  }

  return { historyFor, refreshHistory };
}
