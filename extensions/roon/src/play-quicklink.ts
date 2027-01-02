import { type LaunchProps, showHUD, showToast, Toast } from "@raycast/api";
import { type Kind, type Link, play, readLink } from "./music";
import { inZone, open, refreshMenuBar, showFailure } from "./run";
import { press } from "./store";
import { Refusal, shorten } from "./view";
import { isSilent } from "./volume";

// Where a Quicklink can be made. Search Roon has none for playlists, because they may not be the user's own.
type Place = { title: string; command: string };
const LIBRARY: Place = { title: "Browse Library", command: "browse-library" };
const PLACES: Partial<Record<Kind, Place>> = {
  album: { title: "Search Roon", command: "search" },
  playlist: { title: "Play Playlist", command: "playlists" },
  station: { title: "Play Live Radio", command: "live-radio" },
};

// Without a window Raycast shows this as a HUD, which cuts off a line after about 60 characters.
async function refuse(title: string, message: string, place?: Place) {
  const primaryAction = place && { title: place.title, onAction: () => open(place.command) };
  await showToast({ style: Toast.Style.Failure, title, message, primaryAction });
}

export default async ({ launchContext }: LaunchProps<{ launchContext?: Partial<Link> }>) => {
  const link = readLink(launchContext);
  if (!link) {
    const how = "Press ⌘K on an album, one of your playlists or a station, and choose Create Quicklink.";
    return Object.keys(launchContext ?? {}).length
      ? refuse("This Quicklink cannot be read", "Nothing was played. Create it again.", LIBRARY)
      : refuse("No music selected", how, LIBRARY);
  }
  const { kind, zone: wanted } = link;
  const title = shorten(link.title);
  // Roon takes seconds for a search, enough to press another Quicklink or this one again. Only the last press plays.
  const isLast = press();
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Finding ${title.replace(/…?$/, "…")}`,
    message: wanted?.name ?? "Current zone",
  });
  try {
    const message = await inZone(
      async (roon, zone) => {
        // Also right before each request, because the one that starts the music cannot be taken back.
        const browse: typeof roon.browse = async (options) => {
          if (!isLast()) throw new Error("Another Quicklink was pressed");
          return roon.browse(options);
        };
        const message = `${await play({ ...roon, browse }, zone, link)} in ${zone.display_name}`;
        return isSilent(zone) ? `${message} (muted)` : message;
      },
      wanted,
      isLast,
    );
    await toast.hide();
    await showHUD(message);
    await refreshMenuBar();
  } catch (error) {
    // The press after this one says what happens.
    if (!isLast()) return toast.hide();
    if (!(error instanceof Refusal)) return showFailure(error);
    const again = "Nothing was played. Create the Quicklink again.";
    if (error.reason === "zone") {
      const how = "Nothing was played. Turn it on in Roon, or create the Quicklink again.";
      await refuse(`${wanted?.name} is not available`, how);
    } else if (error.reason === "missing") {
      await refuse(`"${title}" was not found`, again, PLACES[kind]);
    } else if (error.reason === "cover") {
      await refuse(`"${title}" has another cover now`, again, PLACES[kind]);
    } else if (kind === "album") {
      // A new link has the cover that tells them apart.
      await refuse(`Several albums match "${title}"`, again, PLACES[kind]);
    } else {
      await refuse(`Several ${kind}s match "${title}"`, "Nothing was played. Give them different names in Roon.");
    }
  }
};
