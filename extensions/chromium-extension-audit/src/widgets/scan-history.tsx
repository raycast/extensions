import { Action, ActionPanel, Color, Widget } from "@raycast/api";
import { useEffect, useState } from "react";

type Scan = { startedAt: number; findings: number | null };

export default function ScanHistory() {
  const [scans, setScans] = useState<Scan[]>([]);
  const [now, setNow] = useState(Date.now());
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetch("https://example.com/api/scans?limit=500")
      .then((response) => response.json() as Promise<Scan[]>)
      .then((result) => {
        setScans(result);
        setIsLoading(false);
      });
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const nextScanAt = (scans.at(-1)?.startedAt ?? now) + 60 * 60 * 1000;
  const remainingMs = nextScanAt - now;
  const points = scans.map((scan) => (scan.findings === null ? NaN : scan.findings));

  return (
    <Widget.Charts isLoading={isLoading}>
      <Widget.Charts.Item
        title="findings per scan"
        accessories={[{ text: `Next scan in ${Math.round(remainingMs / 1000)}s` }]}
        color={Color.Orange}
        points={points}
        actions={
          <ActionPanel>
            <Action.PickDate title="Pick Scan Date" onChange={() => {}} />
          </ActionPanel>
        }
      />
    </Widget.Charts>
  );
}
