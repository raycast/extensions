import { PulseBarCommandView } from "./CommandView";

export default function Command() {
  return (
    <PulseBarCommandView
      title="PulseBar — Purge Preview"
      args={["purge", "--dry-run"]}
    />
  );
}
