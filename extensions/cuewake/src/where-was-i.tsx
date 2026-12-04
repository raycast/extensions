import {
  Action,
  ActionPanel,
  Application,
  Clipboard,
  closeMainWindow,
  getApplications,
  Icon,
  Keyboard,
  List,
  open,
  showHUD,
} from "@raycast/api";
import { getFavicon } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { GET_CUEWAKE_URL, sendToCuewake } from "./link";
import {
  ago,
  clock,
  Cue,
  cueLine,
  placeLabel,
  laterChoices,
  readSnapshot,
  readTrail,
  recentPlaces,
  sections,
  Snapshot,
  Trail,
  TrailPlace,
  trailLine,
} from "./snapshot";

const kindIcon = { note: Icon.Text, checklist: Icon.CheckList, link: Icon.Link, file: Icon.Document };

/**
 * Where you were before you got interrupted, then the cues waiting elsewhere.
 * The notch already shows cues for the place you're in, so that place isn't listed.
 */
export default function Command() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>();
  const [trail, setTrail] = useState<Trail | null>();
  const [apps, setApps] = useState<Map<string, Application>>(new Map());
  const [gone, setGone] = useState<Set<string>>(new Set());

  useEffect(() => {
    readSnapshot().then((value) => setSnapshot(value ?? null));
    readTrail().then((value) => setTrail(value ?? null));
    getApplications().then((all) => setApps(new Map(all.filter((a) => a.bundleId).map((a) => [a.bundleId!, a]))));
  }, []);

  const places = useMemo(() => recentPlaces(trail ?? undefined), [trail]);
  const groups = useMemo(
    () =>
      sections(
        (snapshot?.cues ?? []).filter((cue) => !gone.has(cue.id)),
        undefined,
      ),
    [snapshot, gone],
  );

  function appFor(bundleId?: string) {
    return bundleId ? apps.get(bundleId) : undefined;
  }

  function trailIcon(place: TrailPlace) {
    if (place.kind === "page" && place.url) return getFavicon(place.url, { fallback: Icon.Globe });
    if (place.kind === "folder") return Icon.Folder;
    const app = appFor(place.bundleId);
    return app ? { fileIcon: app.path } : Icon.AppWindow;
  }

  async function goBack(place: TrailPlace) {
    const app = appFor(place.bundleId);
    await closeMainWindow({ clearRootSearch: true });
    if (place.url) await open(place.url, place.kind === "folder" ? undefined : app);
    else if (app) await open(app.path);
  }

  function placeItem(place: TrailPlace) {
    let host: string | undefined;
    if (place.kind === "page" && place.url) {
      try {
        host = new URL(place.url).hostname.replace(/^www\./, "");
      } catch {
        host = undefined;
      }
    }
    return (
      <List.Item
        key={place.key}
        title={place.name}
        subtitle={host ?? place.appName}
        icon={trailIcon(place)}
        keywords={[place.appName ?? "", host ?? ""]}
        accessories={[{ text: trailLine(place) }]}
        actions={
          <ActionPanel>
            <Action title="Go Back" icon={Icon.ArrowCounterClockwise} onAction={() => goBack(place)} />
            {place.kind === "page" && place.url ? (
              <Action.CopyToClipboard title="Copy Link" content={place.url} shortcut={Keyboard.Shortcut.Common.Copy} />
            ) : null}
          </ActionPanel>
        }
      />
    );
  }

  function cueIcon(cue: Cue) {
    const { place } = cue;
    if ((place.kind === "website" || place.kind === "page") && place.url)
      return getFavicon(place.url, { fallback: Icon.Globe });
    if (place.kind === "folder") return Icon.Folder;
    const app = appFor(place.bundleId);
    return app ? { fileIcon: app.path } : kindIcon[cue.kind];
  }

  async function openCuePlace(cue: Cue) {
    const { place } = cue;
    const app = appFor(place.bundleId);
    if (place.url && place.kind !== "app") {
      await closeMainWindow({ clearRootSearch: true });
      await open(place.url, place.kind === "folder" ? undefined : app);
    } else if (app) {
      await closeMainWindow({ clearRootSearch: true });
      await open(app.path);
    } else {
      await sendToCuewake("show", undefined, { id: cue.id });
    }
  }

  function cueItem(cue: Cue, accessory: string) {
    const { title, subtitle } = cueLine(cue);
    return (
      <List.Item
        key={cue.id}
        title={title}
        subtitle={subtitle}
        icon={cueIcon(cue)}
        keywords={[cue.place.name, cue.text, cue.detail ?? ""]}
        accessories={[{ text: `${placeLabel(cue.place)} · ${accessory}` }]}
        actions={
          <ActionPanel>
            <Action title="Open Place" icon={Icon.ArrowRight} onAction={() => openCuePlace(cue)} />
            <Action
              title="Done"
              icon={Icon.Checkmark}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              onAction={() => {
                setGone(new Set(gone).add(cue.id));
                sendToCuewake("done", undefined, { id: cue.id }, "Done");
              }}
            />
            <ActionPanel.Submenu title="Do Later" icon={Icon.Clock} shortcut={{ modifiers: ["cmd"], key: "l" }}>
              {laterChoices().map((choice) => (
                <Action
                  key={choice.title}
                  title={choice.title}
                  onAction={() => {
                    // Work the time out now, not when the list rendered.
                    const until = laterChoices().find((c) => c.title === choice.title)?.until ?? choice.until;
                    sendToCuewake(
                      "later",
                      undefined,
                      { id: cue.id, until: String(Math.floor(until.getTime() / 1000)) },
                      `Later · ${choice.title}`,
                    );
                  }}
                />
              ))}
            </ActionPanel.Submenu>
            <Action
              title="Copy Text"
              icon={Icon.Clipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
              onAction={async () => {
                await Clipboard.copy(cue.text);
                await showHUD("Copied");
              }}
            />
            <Action
              title="Show in Cuewake"
              icon={Icon.AppWindow}
              shortcut={Keyboard.Shortcut.Common.Open}
              onAction={() => sendToCuewake("show", undefined, { id: cue.id })}
            />
          </ActionPanel>
        }
      />
    );
  }

  const cueCount = groups.due.length + groups.elsewhere.length + groups.later.length;
  const loading = snapshot === undefined || trail === undefined;

  return (
    <List isLoading={loading} searchBarPlaceholder="Search where you were…">
      {!loading && snapshot === null && trail === null ? (
        <List.EmptyView
          icon={{ source: "extension-icon.png" }}
          title="Get Cuewake"
          description="This extension works with Cuewake, the Mac app that remembers where you were working and brings back what you left there."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Get Cuewake" url={GET_CUEWAKE_URL} />
            </ActionPanel>
          }
        />
      ) : !loading && places.length + cueCount === 0 ? (
        <List.EmptyView
          icon={Icon.ArrowCounterClockwise}
          title="Nothing to go back to"
          description="Places you work in for 2 minutes or more show up here after you leave them. Turn on “Remember where I was working” in Cuewake Settings → Privacy."
        />
      ) : null}
      <List.Section title="Where you were">{places.map(placeItem)}</List.Section>
      <List.Section title="Due">{groups.due.map((cue) => cueItem(cue, `due ${clock(cue.reminderAt!)}`))}</List.Section>
      <List.Section title="Cues waiting">
        {groups.elsewhere.map((cue) => cueItem(cue, ago(cue.createdAt)))}
      </List.Section>
      <List.Section title="Later">
        {groups.later.map((cue) => cueItem(cue, `until ${clock(cue.laterUntil!)}`))}
      </List.Section>
    </List>
  );
}
