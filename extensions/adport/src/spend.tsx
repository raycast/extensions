import { Action, ActionPanel, Detail, getPreferenceValues } from "@raycast/api";
import { useEffect, useState } from "react";
export default function Spend() {
  const [text, setText] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("https://app.adport.dev/api/v1/tools/report", {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: {
        Authorization:
          "Bearer " + getPreferenceValues<{ apiKey: string }>().apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        date_range: "today",
        level: "account",
        limit: 1000,
        metrics: ["spend", "conversion_value", "roas"],
      }),
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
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
        setText(
          [
            "# Today",
            ...(!summary.complete || warnings.length
              ? ["Check Adport for incomplete data or warnings."]
              : []),
            ...rows,
          ].join("\n\n") + (rows.length ? "" : "\n\nNo data."),
        );
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setText("Could not load spend. Check your project key.");
      });
    return () => controller.abort();
  }, []);
  return (
    <Detail
      isLoading={!text}
      markdown={text}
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
