import { FileInfoList } from "./components/FileInfoList";
import { SelectionGate } from "./components/SelectionGate";

export default function Command() {
  return <SelectionGate fallbackToFolder>{(paths) => <FileInfoList paths={paths} />}</SelectionGate>;
}
