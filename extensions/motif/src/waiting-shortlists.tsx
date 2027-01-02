import { Color, Icon, LaunchType, MenuBarExtra, launchCommand, showHUD } from "@raycast/api";
import { errorText, useMotif } from "./lib/cli";
import { shortlistLink } from "./lib/links";
import { openAppLink, useMotifApp } from "./lib/motif-app";
import { LIST_WAITING, authorOf, titleOf } from "./lib/shortlists";
import type { Shortlist } from "./lib/types";

/** Counts the proposals that wait for an answer. With none waiting it leaves the menu bar. */
export default function WaitingShortlists() {
  const { data = [], isLoading, error } = useMotif<Shortlist[]>(LIST_WAITING);
  const inApp = useMotifApp();
  const waiting = error ? [] : data;
  if (!isLoading && waiting.length === 0) return null;

  const openShortlists = async (id?: number) => {
    try {
      await launchCommand({
        name: "shortlists",
        type: LaunchType.UserInitiated,
        ...(id !== undefined ? { arguments: { id: String(id) } } : {}),
      });
    } catch (err) {
      await showHUD(`Could not open Shortlists: ${errorText(err)}`);
    }
  };

  const open = async (shortlist: Shortlist) => {
    if (!inApp) return openShortlists(shortlist.id);
    try {
      await openAppLink(shortlistLink(shortlist.id));
    } catch (err) {
      await showHUD(`Could not open Motif: ${errorText(err)}`);
    }
  };

  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={{ source: "menu-bar.svg", tintColor: Color.PrimaryText }}
      title={waiting.length > 0 ? String(waiting.length) : undefined}
      tooltip="Shortlists waiting for you"
    >
      <MenuBarExtra.Section title="Waiting for You">
        {waiting.map((shortlist) => (
          <MenuBarExtra.Item
            key={shortlist.id}
            title={titleOf(shortlist)}
            subtitle={authorOf(shortlist)}
            onAction={() => open(shortlist)}
          />
        ))}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="All Shortlists" icon={Icon.List} onAction={() => openShortlists()} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
