import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef } from "react";
import { resolveCalendarSelection } from "../date-utils";
import { getSavedDefaultCalendar, saveDefaultCalendar } from "../default-calendar";
import { EventKitError, listCalendars } from "../eventkit";
import { CalendarInfo } from "../types";

export interface DefaultCalendarPickerProps {
  isRoot?: boolean;
  onSelected?: (calendar: CalendarInfo | null, calendars: CalendarInfo[]) => void;
  onCalendarsLoaded?: (calendars: CalendarInfo[]) => void;
}

export function DefaultCalendarPicker({ isRoot = false, onSelected, onCalendarsLoaded }: DefaultCalendarPickerProps) {
  const { pop } = useNavigation();
  const onCalendarsLoadedRef = useRef(onCalendarsLoaded);
  onCalendarsLoadedRef.current = onCalendarsLoaded;

  const { data, isLoading, error, revalidate } = usePromise(async () => {
    const [calendars, savedDefault] = await Promise.all([listCalendars(), getSavedDefaultCalendar()]);
    return { calendars, savedDefault };
  }, []);

  useEffect(() => {
    if (data) {
      onCalendarsLoadedRef.current?.(data.calendars);
    }
  }, [data]);

  const calendars = useMemo(() => data?.calendars ?? [], [data]);
  const savedDefault = data?.savedDefault;

  const activeDefaultId = useMemo(() => {
    if (!savedDefault || calendars.length === 0) return undefined;
    return resolveCalendarSelection(calendars, null, savedDefault.calendarLabel, savedDefault.calendarId).calendarId;
  }, [calendars, savedDefault]);

  const hasCustomOverride = Boolean(savedDefault && savedDefault.calendarId);

  const groupedCalendars = useMemo(() => {
    const groups = new Map<string, CalendarInfo[]>();
    for (const cal of calendars) {
      const groupName = cal.source?.trim() || "Calendars";
      const existing = groups.get(groupName);
      if (existing) {
        existing.push(cal);
      } else {
        groups.set(groupName, [cal]);
      }
    }
    return Array.from(groups.entries());
  }, [calendars]);

  const handleSelectDefault = async (cal: CalendarInfo) => {
    try {
      await saveDefaultCalendar(cal);
      const label = cal.source ? `${cal.title} (${cal.source})` : cal.title;
      await showToast({
        style: Toast.Style.Success,
        title: "Default calendar updated",
        message: label,
      });
      onSelected?.(cal, calendars);
      if (isRoot) {
        await revalidate();
      } else {
        pop();
      }
    } catch (err) {
      await showFailureToast(err, { title: "Failed to save default calendar" });
    }
  };

  const handleResetToSystemDefault = async () => {
    try {
      await saveDefaultCalendar(null);
      const sysDefault = calendars.find((c) => c.isDefault) ?? calendars[0] ?? null;
      await showToast({
        style: Toast.Style.Success,
        title: "Using macOS system default",
        message: sysDefault
          ? sysDefault.source
            ? `${sysDefault.title} (${sysDefault.source})`
            : sysDefault.title
          : undefined,
      });
      onSelected?.(sysDefault, calendars);
      if (isRoot) {
        await revalidate();
      } else {
        pop();
      }
    } catch (err) {
      await showFailureToast(err, { title: "Failed to reset default calendar" });
    }
  };

  const errorMessage = error
    ? error instanceof EventKitError && error.code === "PERMISSION_TIMEOUT"
      ? "Calendar permission timed out. Check System Settings → Privacy & Security → Calendars."
      : error.message
    : null;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search calendars by name or account…">
      {errorMessage ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Calendar Access Needed"
          description={errorMessage}
          actions={
            <ActionPanel>
              <Action
                title="Retry Calendar Access"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void revalidate()}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : !isLoading && calendars.length === 0 ? (
        <List.EmptyView
          icon={Icon.Calendar}
          title="No Writable Calendars Found"
          description="Enable a calendar account in macOS System Settings → Internet Accounts."
          actions={
            <ActionPanel>
              <Action
                title="Reload Calendars"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void revalidate()}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : (
        groupedCalendars.map(([source, items]) => (
          <List.Section key={source} title={source}>
            {items.map((cal) => {
              const isCurrentDefault = cal.id === activeDefaultId;
              const accessories: List.Item.Accessory[] = [];
              if (cal.isDefault) {
                accessories.push({ text: "macOS Default" });
              }
              if (isCurrentDefault) {
                accessories.push({ tag: { value: "Active Default", color: Color.Green } });
              }

              return (
                <List.Item
                  key={cal.id}
                  title={cal.title}
                  subtitle={cal.source}
                  keywords={[cal.title, cal.source, `${cal.title} (${cal.source})`]}
                  icon={{
                    source: isCurrentDefault ? Icon.CheckCircle : Icon.Dot,
                    tintColor: cal.color || Color.Blue,
                  }}
                  accessories={accessories}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Default Calendar">
                        <Action
                          title="Set as Default Calendar"
                          icon={Icon.CheckCircle}
                          onAction={() => void handleSelectDefault(cal)}
                        />
                        {hasCustomOverride && (
                          <Action
                            title="Use macOS System Default"
                            icon={Icon.ArrowCounterClockwise}
                            shortcut={Keyboard.Shortcut.Common.Remove}
                            onAction={() => void handleResetToSystemDefault()}
                          />
                        )}
                      </ActionPanel.Section>
                      <ActionPanel.Section title="Settings">
                        <Action
                          title="Reload Calendars"
                          icon={Icon.ArrowClockwise}
                          shortcut={Keyboard.Shortcut.Common.Refresh}
                          onAction={() => void revalidate()}
                        />
                        <Action
                          title="Open Extension Preferences"
                          icon={Icon.Gear}
                          shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
                          onAction={openExtensionPreferences}
                        />
                      </ActionPanel.Section>
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        ))
      )}
    </List>
  );
}
