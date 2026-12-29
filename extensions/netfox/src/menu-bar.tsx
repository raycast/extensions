import {
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openCommandPreferences,
  showHUD,
} from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { kindOf } from "./components/look";
import { Device } from "./lib/documents";
import { DOWNLOAD_URL, explain, HELP_URL, NetfoxFailure } from "./lib/failure";
import { allSeen, keepLook, newSince, storedLook, tryToKeepLook } from "./lib/looks";
import { alerts, ask, DEVICES, openNetfox, store } from "./lib/netfox";
import { AlertRow, alertRows } from "./lib/rows";
import { ago, clean, count, nowSeconds, timeOfDay } from "./lib/text";

/** How many new devices are named; the rest are counted. */
const NAMED = 8;
/** The alerts worth a glance: the latest few, of the last week. */
const ALERTS = 5;
const RECENT = 7 * 86_400;

type Glance = { asOf: number; demoMode: boolean; fresh: Device[]; recent: AlertRow[] };

/** What the menu shows now, never from a kept answer: a number in the menu bar has no room to say its age. */
async function load(): Promise<Glance | NetfoxFailure> {
  try {
    const [{ devices, asOf, demoMode }, latest] = await Promise.all([ask(DEVICES), ask(alerts(ALERTS))]);
    // the first time, everything is known already: news are counted from here
    const look = (await storedLook(store, demoMode)) ?? (await tryToKeepLook(store, demoMode, allSeen(asOf)));
    return {
      asOf,
      demoMode,
      fresh: newSince(devices, look.at),
      recent: alertRows(
        latest.alerts.filter((alert) => asOf - alert.at < RECENT),
        devices,
        asOf,
      ),
    };
  } catch (error) {
    return error instanceof NetfoxFailure ? error : new NetfoxFailure("unreadable", (error as Error).message);
  }
}

/** How many are new, and when that was so. */
type Tally = { fresh: number; asOf: number };
const NONE: Tally = { fresh: 0, asOf: 0 };
const tallyOf = (data: Glance | NetfoxFailure): Tally =>
  data instanceof NetfoxFailure ? NONE : { fresh: data.fresh.length, asOf: data.asOf };
/** Two of this command's intervals. */
const LATELY = 10 * 60;

/** What an item does. Its failure is said in a HUD: a menu has no window for a toast. */
async function orSay(failure: string, act: () => Promise<unknown>) {
  try {
    await act();
  } catch {
    await showHUD(failure);
  }
}

const go = (name: "devices" | "new-devices" | "listeners", search?: string) =>
  orSay("Could not open the command", () =>
    launchCommand({ name, type: LaunchType.UserInitiated, context: search ? { search } : undefined }),
  );
const visit = (url: string) => orSay("Could not open the page", () => open(url));

export default function Command() {
  const { onlyWhenNew } = getPreferenceValues<Preferences.MenuBar>();
  const { data, isLoading, revalidate } = usePromise(load, []);
  const glance = data && !(data instanceof NetfoxFailure) ? data : null;
  const failure = data instanceof NetfoxFailure ? data : null;

  // the number the menu bar already has stays while the next is read, or it would blink at every
  // interval; not one from before the Mac slept
  const [last, setLast] = useCachedState("menu-bar.last", NONE);
  const { fresh, asOf } = data ? tallyOf(data) : nowSeconds() - last.asOf < LATELY ? last : NONE;
  useEffect(() => {
    if (data) setLast(tallyOf(data));
  }, [data, setLast]);

  const markSeen = async () => {
    if (!glance) return;
    await orSay("Could not mark them as seen", () => keepLook(store, glance.demoMode, allSeen(glance.asOf)));
    revalidate();
  };

  // only once it has its answer: `isLoading` is what keeps Raycast from unloading the command before
  if (onlyWhenNew && fresh === 0 && !isLoading) return null;

  return (
    <MenuBarExtra
      icon={Icon.Network}
      title={fresh > 0 ? String(fresh) : undefined}
      tooltip={
        failure
          ? explain(failure).title
          : fresh > 0
            ? `${count(fresh, "new device")} on your network, as of ${timeOfDay(asOf)}`
            : "Netfox"
      }
      isLoading={isLoading}
    >
      {failure && <FailureItems failure={failure} />}
      {glance && (
        <>
          <MenuBarExtra.Section title="New Devices">
            {fresh === 0 && <MenuBarExtra.Item title="None Since You Last Looked" />}
            {glance.fresh.slice(0, NAMED).map((device, index) => (
              <MenuBarExtra.Item
                key={`${device.mac ?? device.name}-${index}`}
                icon={kindOf(device.kind).icon}
                title={short(device.name)}
                subtitle={[device.ipv4, device.firstSeen && ago(device.firstSeen, glance.asOf)]
                  .filter(Boolean)
                  .join("  ·  ")}
                onAction={() => go("new-devices")}
              />
            ))}
            {fresh > NAMED && <MenuBarExtra.Item title={`${fresh - NAMED} More…`} onAction={() => go("new-devices")} />}
            {fresh > 0 && <MenuBarExtra.Item title="Mark All as Seen" icon={Icon.Check} onAction={markSeen} />}
          </MenuBarExtra.Section>
          {glance.recent.length > 0 && (
            <MenuBarExtra.Section title="Recent Alerts">
              {glance.recent.map(({ title, subtitle, tooltip, search, isAboutThisMac }) => (
                <MenuBarExtra.Item
                  key={`${title}-${subtitle}`}
                  icon={Icon.Bell}
                  title={title}
                  subtitle={subtitle}
                  tooltip={tooltip}
                  onAction={() => (isAboutThisMac ? go("listeners") : go("devices", search))}
                />
              ))}
            </MenuBarExtra.Section>
          )}
        </>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Search Devices" icon={Icon.MagnifyingGlass} onAction={() => go("devices")} />
        {failure?.kind !== "missing" && (
          <MenuBarExtra.Item
            title="Open Netfox"
            icon={Icon.AppWindow}
            onAction={() => orSay("Could not open Netfox", openNetfox)}
          />
        )}
        <MenuBarExtra.Item title="Settings…" icon={Icon.Gear} onAction={() => openCommandPreferences()} />
      </MenuBarExtra.Section>
      {glance && (
        // the hour and not "just now": an open menu shows what was drawn, whenever that was
        <MenuBarExtra.Section>
          <MenuBarExtra.Item title={`As of ${timeOfDay(glance.asOf)}${glance.demoMode ? ", in Demo Mode" : ""}`} />
        </MenuBarExtra.Section>
      )}
    </MenuBarExtra>
  );
}

const short = (text: string) => clean(text, 60);

function FailureItems({ failure }: { failure: NetfoxFailure }) {
  const { title, text } = explain(failure);
  return (
    <MenuBarExtra.Section>
      <MenuBarExtra.Item title={title} icon={Icon.Info} tooltip={text} />
      {(failure.kind === "missing" || failure.kind === "outdated") && (
        <MenuBarExtra.Item title="Download Netfox" icon={Icon.Download} onAction={() => visit(DOWNLOAD_URL)} />
      )}
      {failure.kind === "notAllowed" && (
        <MenuBarExtra.Item title="How to Allow It in Netfox" icon={Icon.Book} onAction={() => visit(HELP_URL)} />
      )}
    </MenuBarExtra.Section>
  );
}
