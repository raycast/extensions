import {
  Action,
  ActionPanel,
  getApplications,
  getFrontmostApplication,
  Icon,
  LaunchProps,
  List,
  useNavigation,
} from "@raycast/api";
import { getFavicon } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { sendToCuewake } from "./link";
import { App, cueFor, namesItsPlace, Place, rankPlaces } from "./place";

const ignored = new Set(["com.raycast.macos", "com.cuewake.Cuewake", "com.cuewake.Cuewake.sandbox"]);

function iconFor(place: Place) {
  return place.kind === "app"
    ? { fileIcon: place.path }
    : getFavicon(`https://${place.host}`, { fallback: Icon.Globe });
}

function useApps() {
  const [apps, setApps] = useState<App[]>([]);
  const [here, setHere] = useState<App>();
  useEffect(() => {
    getFrontmostApplication()
      .then(setHere)
      .catch(() => undefined);
    getApplications().then((all) =>
      setApps(all.filter((app) => app.path.endsWith(".app") && !ignored.has(app.bundleId ?? ""))),
    );
  }, []);
  return { apps, here };
}

/** Step 2: where should it wait? Enter right away keeps it here; type and the app or site shows with its icon. */
function ChoosePlace({ cue, apps, here }: { cue: string; apps: App[]; here?: App }) {
  const [typed, setTyped] = useState("");
  const places = useMemo(() => rankPlaces(typed, apps), [typed, apps]);
  const leave = (place?: Place | string) => sendToCuewake("leave", cueFor(cue, place));

  return (
    <List
      filtering={false}
      onSearchTextChange={setTyped}
      navigationTitle={cue}
      searchBarPlaceholder="Where? App or website"
    >
      {typed.trim() === "" && (
        <List.Item
          title="Here"
          subtitle={here?.name}
          icon={here ? { fileIcon: here.path } : Icon.Pin}
          actions={
            <ActionPanel>
              <Action title="Leave It Here" icon={Icon.Pin} onAction={() => leave()} />
            </ActionPanel>
          }
        />
      )}
      {places.map((place) => (
        <List.Item
          key={place.kind === "app" ? place.path : place.host}
          title={place.kind === "app" ? place.name : place.name}
          subtitle={place.kind === "site" && place.name !== place.host ? place.host : undefined}
          icon={iconFor(place)}
          accessories={[{ text: place.kind === "app" ? "App" : "Website" }]}
          actions={
            <ActionPanel>
              <Action title="Leave It There" icon={Icon.Pin} onAction={() => leave(place)} />
            </ActionPanel>
          }
        />
      ))}
      {typed.trim() !== "" && places.length === 0 && (
        <List.Item
          title={typed.trim()}
          subtitle="Cuewake will look for it"
          icon={Icon.MagnifyingGlass}
          actions={
            <ActionPanel>
              <Action title="Leave It There" icon={Icon.Pin} onAction={() => leave(typed)} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

/** Step 1, like the notch: what should be here when you come back? */
export default function Command(props: LaunchProps) {
  const { push } = useNavigation();
  const { apps, here } = useApps();
  const [text, setText] = useState(props.fallbackText ?? "");
  const cue = text.trim();
  const direct = namesItsPlace(cue);

  return (
    <List
      filtering={false}
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder="What should be here when you come back?"
    >
      <List.EmptyView
        icon={here ? { fileIcon: here.path } : Icon.Pin}
        title={cue || (here ? `Leave it here · ${here.name}` : "Leave it here")}
        description={
          cue
            ? direct
              ? "Press Enter to leave it there"
              : "Press Enter, then choose where it waits"
            : "Next you choose where it waits: here, or any app or website"
        }
        actions={
          cue ? (
            <ActionPanel>
              {direct ? (
                <Action title="Leave It There" icon={Icon.Pin} onAction={() => sendToCuewake("leave", cue)} />
              ) : (
                <Action
                  title="Choose Where"
                  icon={Icon.ArrowRight}
                  onAction={() => push(<ChoosePlace cue={cue} apps={apps} here={here} />)}
                />
              )}
              <Action
                title="Leave It Here"
                icon={Icon.Pin}
                shortcut={{ modifiers: ["cmd"], key: "return" }}
                onAction={() => sendToCuewake("leave", cue)}
              />
            </ActionPanel>
          ) : undefined
        }
      />
    </List>
  );
}
