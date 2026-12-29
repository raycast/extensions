import { Color, Icon, List } from "@raycast/api";
import { useEffect, useState } from "react";
import { Rows } from "./components/rows";
import { links } from "./lib/links";
import { readLocalNetwork } from "./lib/local-network";
import { msText, speedText, type Progress, type SpeedResult } from "./lib/speed";
import { runSpeedTest } from "./lib/speed-line";
import { speedRows } from "./lib/speed-rows";
import { Failure } from "./lib/ui";

export default function Command() {
  const [run, setRun] = useState(0);
  const [progress, setProgress] = useState<Progress>();
  const [result, setResult] = useState<{ speed: SpeedResult; tunnel: string | null }>();
  const [error, setError] = useState<Error>();

  // Leaving the command stops the test.
  useEffect(() => {
    const stop = new AbortController();
    setProgress(undefined);
    setResult(undefined);
    setError(undefined);
    Promise.all([runSpeedTest(stop.signal, setProgress), readLocalNetwork()])
      .then(([speed, local]) => {
        if (!stop.signal.aborted) setResult({ speed, tunnel: local?.tunnel ?? null });
      })
      .catch((e: unknown) => {
        if (!stop.signal.aborted) setError(e instanceof Error ? e : new Error(String(e)));
      });
    return () => stop.abort();
  }, [run]);

  const again = () => setRun((n) => n + 1);
  return (
    <List isLoading={!result && !error} searchBarPlaceholder="Filter results">
      {error ? (
        <Failure error={error} retry={again} />
      ) : result ? (
        // A heading here too: without one, the rows move up and the highlight lands on the next one.
        <List.Section title="Result">
          <Rows
            rows={speedRows(result.speed, result.tunnel)}
            url={links.speed()}
            json={result.speed}
            reload={again}
            reloadTitle="Test Again"
          />
        </List.Section>
      ) : (
        <Running progress={progress} />
      )}
    </List>
  );
}

function Running({ progress }: { progress?: Progress }) {
  const step = progress?.step ?? "latency";
  const live = progress?.live === undefined ? "Measuring…" : speedText(progress.live);
  // In the result's order, so the highlighted row stays the same when the test ends.
  const rows = [
    {
      label: "Download",
      icon: Icon.ArrowDown,
      value:
        progress?.download !== undefined
          ? speedText(progress.download)
          : step === "download"
            ? live
            : "Next",
    },
    { label: "Upload", icon: Icon.ArrowUp, value: step === "upload" ? live : "Next" },
    {
      label: "Latency",
      icon: Icon.Clock,
      value: progress?.latency === undefined ? "Measuring…" : msText(progress.latency),
    },
  ];
  return (
    <List.Section title="Testing" subtitle="About 20 seconds. Leaving stops it">
      {rows.map((r) => (
        <List.Item
          key={r.label}
          icon={{ source: r.icon, tintColor: Color.SecondaryText }}
          title={r.value}
          subtitle={r.label}
        />
      ))}
    </List.Section>
  );
}
