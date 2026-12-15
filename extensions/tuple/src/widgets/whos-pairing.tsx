import { Action, ActionPanel, Color, Icon, Image, Widget } from "@raycast/api";
import { joinCallWithFeedback, joinRoomWithFeedback } from "../lib/call-actions";
import { andOthers } from "../lib/calls";
import { useTupleJson } from "../lib/hooks";
import { OngoingCall } from "../lib/types";
import { errorCard, launch, useAvatars, useRefreshWhileVisible } from "../lib/widget";

export default function WhosPairing() {
  const calls = useTupleJson<OngoingCall[] | null>(["call", "list"]);
  const avatars = useAvatars();
  useRefreshWhileVisible(calls.revalidate, 15_000);
  const failure = calls.error ? errorCard(calls.error, calls.revalidate) : undefined;
  // Your own call first, then calls you can join.
  const ongoing = [...(calls.data ?? [])]
    .sort((a, b) => Number(b.current) - Number(a.current) || Number(b.joinable) - Number(a.joinable))
    .slice(0, 12);

  return (
    <Widget.List
      isLoading={calls.isLoading || avatars.isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        failure?.actions ?? (
          <ActionPanel>
            <Action title="Search Contacts" icon={Icon.TwoPeople} onAction={() => launch("search-contacts")} />
            <Action title="Search Rooms" icon={Icon.House} onAction={() => launch("search-rooms")} />
          </ActionPanel>
        )
      }
    >
      {failure?.emptyState ?? <Widget.EmptyState title="Nobody’s Pairing" subtitle="No ongoing calls right now" />}
      {!failure &&
        ongoing.map((call) => (
          <CallRow key={call.id} call={call} avatar={avatars.avatar} onChange={calls.revalidate} />
        ))}
    </Widget.List>
  );
}

function CallRow({
  call,
  avatar,
  onChange,
}: {
  call: OngoingCall;
  avatar: (email: string | undefined) => Image.ImageLike;
  onChange: () => void;
}) {
  const people = callLabel(call);
  const roomName = call.room?.name.trim();
  const headcount = call.participants.length + call.unknown_participants;
  // Your own call says who else is on it; other rooms say how many are inside.
  const status = call.current
    ? { value: andOthers("You", headcount - 1), color: Color.Green }
    : call.joinable
      ? { value: "Join", color: Color.Orange }
      : { value: "Full", color: Color.SecondaryText };
  const subtitle = roomName && !call.current ? `${headcount} ${headcount === 1 ? "person" : "people"}` : undefined;
  const firstPerson = call.participants[0];
  const everyone = [...call.participants.map((person) => person.full_name)];
  if (call.unknown_participants > 0) everyone.push(`${call.unknown_participants} more`);
  const canJoin = call.joinable && !call.current;

  return (
    <Widget.List.Item
      id={call.id}
      title={people}
      subtitle={subtitle}
      icon={{ value: avatar(firstPerson?.email), tooltip: everyone.join(", ") }}
      accessories={[{ text: status, tooltip: `${headcount} of ${call.capacity}` }]}
      actions={
        canJoin ? (
          <ActionPanel>
            {call.room ? (
              <Action
                title={roomName ? `Join ${roomName}` : "Join Call"}
                icon={Icon.Phone}
                onAction={() => joinRoomWithFeedback(call.room!.slug, roomName || people).then(onChange)}
              />
            ) : (
              firstPerson && (
                <Action
                  title="Join Call"
                  icon={Icon.Phone}
                  onAction={() => joinCallWithFeedback(firstPerson.email, firstPerson.full_name).then(onChange)}
                />
              )
            )}
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

/** A room's name, which people recognize, or who's on the call: "Jordan + 3 others". */
function callLabel(call: OngoingCall): string {
  // Personal rooms have no name, so they fall through to who's in them.
  if (call.room?.name.trim()) return call.room.name.trim();
  const [first] = call.participants;
  if (!first) return call.anonymous ? "Private call" : "Call";
  const others = call.participants.length - 1 + call.unknown_participants;
  return andOthers(first.full_name.trim() || first.email, others);
}
