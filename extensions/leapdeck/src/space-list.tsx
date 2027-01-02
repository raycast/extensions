import { Action, ActionPanel, Application, Color, getApplications, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { WEBSITE } from "./links";
import { byDisplay, Listing, Space } from "./spaces";
import { useSpaces } from "./use-spaces";

const BUNDLE_ID = "com.pigontech.leapdeck.mac";

interface Props {
  placeholder: string;
  /** What Return does, said of a Space the owner typed because there is no list to pick from. */
  verb: string;
  /** A Space's number, or what was typed. */
  actions: (target: string, space: Space | undefined, listing: Listing | null) => React.ReactNode;
}

/** Every Space on this Mac, or a way to name one when Leapdeck has not sent them. */
export function SpaceList({ placeholder, verb, actions }: Props) {
  const listing = useSpaces();
  const [typed, setTyped] = useState("");
  const { data: apps, error } = usePromise(getApplications, [], { execute: listing === null });

  if (listing) {
    const displays = byDisplay(listing);
    return (
      <List searchBarPlaceholder={placeholder}>
        {displays.map(({ display, spaces }) => (
          <List.Section key={display.id} title={displays.length > 1 ? display.name : undefined}>
            {spaces.map((space) => (
              <List.Item
                key={space.number}
                title={space.name}
                subtitle={space.name === space.macOSName ? undefined : space.macOSName}
                icon={space.appPath ? { fileIcon: space.appPath } : Icon.Desktop}
                keywords={[String(space.number), space.macOSName, space.app ?? ""].filter(Boolean)}
                accessories={[
                  ...(space.showing ? [{ tag: { value: "Showing", color: Color.Green } }] : []),
                  { text: String(space.number), tooltip: `Space ${space.number}` },
                ]}
                actions={<ActionPanel>{actions(String(space.number), space, listing)}</ActionPanel>}
              />
            ))}
          </List.Section>
        ))}
      </List>
    );
  }

  const target = typed.trim();
  // Until it is known whether Leapdeck is installed, an empty list would say "No Results".
  const looking = listing === undefined || (!apps && !error);
  return (
    <List
      isLoading={looking}
      searchBarPlaceholder="Type a Space's name or number"
      filtering={false}
      onSearchTextChange={setTyped}
    >
      {listing === null && target !== "" && (
        <List.Item
          title={`${verb} “${target}”`}
          icon={Icon.Desktop}
          actions={<ActionPanel>{actions(target, undefined, null)}</ActionPanel>}
        />
      )}
      {!looking && <NoList app={apps?.find((one) => one.bundleId === BUNDLE_ID)} />}
    </List>
  );
}

/** Shown over an empty search: Leapdeck is missing, closed, or too old to list its Spaces. */
function NoList({ app }: { app: Application | undefined }) {
  return app ? (
    <List.EmptyView
      icon={{ fileIcon: app.path }}
      title="Type a Space's name or number"
      description="To see your Spaces listed here, open Leapdeck and keep it up to date."
      actions={
        <ActionPanel>
          <Action.Open title="Open Leapdeck" target={app.path} icon={Icon.AppWindow} />
        </ActionPanel>
      }
    />
  ) : (
    <List.EmptyView
      icon={Icon.Download}
      title="Leapdeck is not installed"
      description="These commands need the Leapdeck app for Mac."
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Get Leapdeck" url={WEBSITE} />
        </ActionPanel>
      }
    />
  );
}
