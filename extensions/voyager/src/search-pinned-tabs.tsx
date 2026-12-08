import { PinnedTabSearch } from "$lib/pages/pinned-tab-search";
import { CommandEntry } from "$lib/pages/shared/command-entry";
import { VoyagerSessionProvider } from "$lib/pages/shared/voyager-session-context";

export default function Command() {
  return (
    <CommandEntry>
      <VoyagerSessionProvider>
        <PinnedTabSearch />
      </VoyagerSessionProvider>
    </CommandEntry>
  );
}
