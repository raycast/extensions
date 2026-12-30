import type { Row } from "./rows";
import { msText, speedText, VERDICTS, type SpeedResult } from "./speed";

export function speedRows(r: SpeedResult, tunnel: string | null): Row[] {
  const rows: Row[] = [
    { id: "download", label: "Download", value: speedText(r.download_mbps) },
    r.upload_mbps === null
      ? {
          id: "upload",
          label: "Upload",
          value: "Not measured",
          note: r.upload_error ?? undefined,
          flag: true,
        }
      : { id: "upload", label: "Upload", value: speedText(r.upload_mbps) },
    {
      id: "latency",
      label: "Latency",
      value: msText(r.latency_ms),
      note: r.jitter_ms === null ? undefined : `Jitter ${msText(r.jitter_ms)}`,
    },
  ];
  if (r.latency_added_under_load_ms !== null && r.under_load_grade) {
    const poor = r.under_load_grade === "poor";
    rows.push({
      id: "loaded",
      label: "Latency under load",
      value: `+${msText(r.latency_added_under_load_ms)}`,
      note: VERDICTS[r.under_load_grade],
      flag: poor,
    });
    if (poor)
      rows.push({
        id: "fix",
        label: "What to do",
        value: "Turn on Smart Queue, SQM or QoS in your router's settings",
      });
  }
  if (tunnel)
    rows.push({
      id: "tunnel",
      label: "VPN on this Mac",
      value: `On (${tunnel})`,
      note: "This is the speed through your VPN",
    });
  return rows;
}
