import { Icon, launchCommand, LaunchType, MenuBarExtra } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { fetchActiveMeetings } from "@/entities/meeting/api";
import { openLiveMeeting } from "@/shared/lib/links";

async function openExtensionCommand(name: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: `Could not open ${name}` });
  }
}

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
          onAction={() => void openExtensionCommand("upcoming-meetings")}
        />
        <MenuBarExtra.Item
          icon={Icon.AddPerson}
          title="Send Fred to Live Meeting"
          onAction={() => void openExtensionCommand("add-to-meeting")}
        />
        <MenuBarExtra.Item
          icon={Icon.MagnifyingGlass}
          title="Search Meetings"
          onAction={() => void openExtensionCommand("search-meetings")}
        />
        <MenuBarExtra.Item icon={Icon.ArrowClockwise} title="Refresh" onAction={() => void revalidate()} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
