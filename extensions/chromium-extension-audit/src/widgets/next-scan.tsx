import { Widget } from "@raycast/api";
import { useEffect, useState } from "react";

const SCAN_INTERVAL_MS = 60 * 60 * 1000;

export default function NextScan() {
  const [remaining, setRemaining] = useState(SCAN_INTERVAL_MS);

  useEffect(() => {
    setInterval(() => setRemaining((value) => value - 1000), 1000);
  }, []);

  const minutes = Math.floor(remaining / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1000);

  return <Widget.Status isLoading={false} title={`Next scan in ${minutes}:${String(seconds).padStart(2, "0")}`} />;
}
