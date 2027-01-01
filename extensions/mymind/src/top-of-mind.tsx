import { ObjectList } from "./components/ObjectList";

export default function TopOfMindCommand() {
  return (
    <ObjectList
      topOfMind
      searchBarPlaceholder="Filter Top of Mind…"
      emptyTitle="Nothing in Top of Mind"
      emptyDescription="Add items to Top of Mind in mymind or from Search mymind with full access."
      errorTitle="Couldn't load Top of Mind"
    />
  );
}
