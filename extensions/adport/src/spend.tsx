import { Action, ActionPanel, Detail, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";

export default function Spend() {
  const abortable = useRef<AbortController | null>(null);
  const { apiKey } = getPreferenceValues<Preferences>();
  const { data, error, isLoading } = usePromise(
    async () => {
      const r = await fetch("https://app.adport.dev/api/v1/tools/report", {
        method: "POST",
        redirect: "error",
        signal: abortable.current?.signal,
        headers: {
          Authorization: "Bearer " + apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          date_range: "today",
          level: "account",
          limit: 1000,
          metrics: ["spend", "conversion_value", "roas"],
        }),
      });
      if (!r.ok)
        throw new Error("Check your Adport project key and try again.");
      const { summary, warnings } = await r.json();
      const rows = summary.groups.map(
        ({
          currency,
          metrics,
        }: {
          currency: string | null;
          metrics: { spend: number | null; roas: number | null };
        }) =>
          "## " +
          (currency ?? "Unknown currency") +
          "  ·  " +
          (metrics.spend?.toFixed(2) ?? "N/A") +
          " spent  ·  ROAS " +
          (metrics.roas?.toFixed(2) ?? "N/A"),
      );
      return (
        [
          "# Today",
          ...(!summary.complete || warnings.length
            ? ["Check Adport for incomplete data or warnings."]
            : []),
          ...rows,
        ].join("\n\n") + (rows.length ? "" : "\n\nNo data.")
      );
    },
    [],
    { abortable, failureToastOptions: { title: "Could not load ad spend" } },
  );
  return (
    <Detail
      isLoading={isLoading}
      markdown={error ? "Could not load spend. Check your project key." : data}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Review Changes"
            url="https://app.adport.dev/dashboard/approvals"
          />
        </ActionPanel>
      }
    />
  );
}
