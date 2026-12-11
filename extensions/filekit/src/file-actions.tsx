import { FileActionsList } from "./components/FileActionsList";
import { SelectionGate } from "./components/SelectionGate";

export default function Command() {
  return (
    <SelectionGate fallbackToFolder>
      {(paths, usedFolder) => <FileActionsList paths={paths} usedFolder={usedFolder} />}
    </SelectionGate>
  );
}
