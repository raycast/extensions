import { Icon, launchCommand, LaunchType, MenuBarExtra } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { fetchActiveMeetings } from "@/entities/meeting/api";
import { openLiveMeeting } from "@/shared/lib/links";

export function ActiveMeetingsMenuBar() {
  const {
    data: meetings,
    isLoading,
    revalidate,
  } = useCachedPromise(async () => fetchActiveMeetings(), [], {
    keepPreviousData: true,
  });

  const activeList = meetings ?? [];
  const count = activeList.length;

  return (
    <MenuBarExtra
      icon={count > 0 ? Icon.CircleFilled : "extension-icon.png"}
      title={count > 0 ? `${count} Live` : undefined}
      tooltip={count > 0 ? `${count} active Fireflies meeting${count === 1 ? "" : "s"}` : "Fireflies.ai"}
      isLoading={isLoading}
    >
      <MenuBarExtra.Section title={count > 0 ? `Live Meetings (${count})` : "No Active Meetings"}>
        {activeList.map((meeting) => (
          <MenuBarExtra.Item
            key={meeting.id}
            icon={Icon.Video}
            title={meeting.title || "Live Meeting"}
            subtitle={meeting.state ?? "recording"}
            onAction={() => void openLiveMeeting(meeting.id)}
          />
        ))}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Quick Actions">
        <MenuBarExtra.Item
          icon={Icon.Calendar}
          title="Upcoming Meetings & Prep"
          onAction={() => void launchCommand({ name: "upcoming-meetings", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item
          icon={Icon.AddPerson}
          title="Send Fred to Live Meeting"
          onAction={() => void launchCommand({ name: "add-to-meeting", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item
          icon={Icon.MagnifyingGlass}
          title="Search Meetings"
          onAction={() => void launchCommand({ name: "search-meetings", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item icon={Icon.ArrowClockwise} title="Refresh" onAction={() => void revalidate()} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
