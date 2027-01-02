import { ChecksumList } from "./components/ChecksumList";
import { SelectionGate } from "./components/SelectionGate";

export default function Command() {
  return <SelectionGate>{(paths) => <ChecksumList paths={paths} />}</SelectionGate>;
}
