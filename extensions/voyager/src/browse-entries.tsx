import { LocationBrowser } from "$lib/pages/location-browser";
import { CommandEntry } from "$lib/pages/shared/command-entry";
import { VoyagerSessionProvider } from "$lib/pages/shared/voyager-session-context";

export default function Command() {
  return (
    <CommandEntry>
      <VoyagerSessionProvider>
        <LocationBrowser />
      </VoyagerSessionProvider>
    </CommandEntry>
  );
}
