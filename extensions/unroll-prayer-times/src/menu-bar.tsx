import {
  Clipboard,
  Icon,
  LaunchType,
  MenuBarExtra,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
  open,
} from "@raycast/api";

import { showFailureToast } from "@raycast/utils";

import { NAMES, UNROLL_URL, eventIcon } from "./lib/brand";
import { errorText, usePrayerData } from "./lib/data";
import { clock, countdown, longDate } from "./lib/format";
import { whereNow } from "./lib/schedule";
import { EVENTS, hijriLabel } from "./lib/times";
import { dayText } from "./lib/text";

/** Opens another command of the extension, and says so when it cannot (turned off in Raycast's settings). */
async function launch(name: "prayer-times" | "monthly-timetable") {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, {
      title: "Couldn't open the command",
      message: "Check that it is turned on in Raycast's settings",
    });
  }
}
export default function MenuBar() {
  const { menuBarStyle } = getPreferenceValues<Preferences.MenuBar>();
  const { data, isLoading, error } = usePrayerData();
  const now = new Date();
  const where = data ? whereNow(data.days, now) : undefined;
  const next = where?.next;

  let title: string | undefined;
  if (next) {
    const left = countdown(next.at.getTime() - now.getTime());
    if (menuBarStyle === "time") title = `${NAMES[next.name]} ${clock(next.iso)}`;
    else if (menuBarStyle === "short") title = left;
    else if (menuBarStyle !== "icon") title = `${NAMES[next.name]} ${left}`;
  }

  const day = where?.today;
  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={next ? eventIcon(next.name) : "extension-icon.png"}
      title={title}
      tooltip={next ? `${NAMES[next.name]} at ${clock(next.iso)}` : "Prayer times"}
    >
      {error && !data && <MenuBarExtra.Item title={errorText(error).title} icon={Icon.ExclamationMark} />}
      {day && data && (
        <MenuBarExtra.Section title={`${data.place.name}, ${longDate(day.dateKey)}`}>
          {EVENTS.map((name) => {
            const iso = day.times[name];
            const passed = new Date(iso) <= now;
            const isCurrent = where?.current?.iso === iso && name !== "sunrise";
            return (
              <MenuBarExtra.Item
                key={name}
                icon={eventIcon(name, passed && !isCurrent)}
                title={isCurrent ? `${NAMES[name]}, now` : NAMES[name]}
                subtitle={clock(iso)}
                onAction={() => Clipboard.copy(`${NAMES[name]} ${clock(iso)}`)}
              />
            );
          })}
        </MenuBarExtra.Section>
      )}
      {day && (
        <MenuBarExtra.Section>
          {<MenuBarExtra.Item title={hijriLabel(day.hijri)} icon={Icon.Moon} />}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Show Prayer Times" icon={Icon.List} onAction={() => launch("prayer-times")} />
        <MenuBarExtra.Item
          title="Show Monthly Timetable"
          icon={Icon.Calendar}
          onAction={() => launch("monthly-timetable")}
        />
        {day && data && (
          <MenuBarExtra.Item
            title="Copy Today's Times"
            icon={Icon.Clipboard}
            onAction={() => Clipboard.copy(dayText(day, data.place))}
          />
        )}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Change City or Method…" icon={Icon.Gear} onAction={openExtensionPreferences} />
        <MenuBarExtra.Item title="Get Unroll for iPhone" icon={Icon.Mobile} onAction={() => open(UNROLL_URL)} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
