import { PulseBarCommandView } from "./CommandView";

export default function Command() {
  return (
    <PulseBarCommandView title="PulseBar — System Status" args={["status"]} />
  );
}
