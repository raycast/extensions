import { PulseBarCommandView } from "./CommandView";

export default function Command() {
  return <PulseBarCommandView args={["purge", "--dry-run"]} />;
}
