import { Action, ActionPanel, Color, Icon, Image, Widget } from "@raycast/api";
import { byName, joinCallWithFeedback } from "../lib/call-actions";
import { useTupleJson } from "../lib/hooks";
import { Contact, contactCallAction } from "../lib/types";
import { errorCard, launch, useRefreshWhileVisible } from "../lib/widget";

export default function PairNow() {
  const contacts = useTupleJson<Contact[] | null>(["contacts", "list"]);
  useRefreshWhileVisible(contacts.revalidate, 15_000);
  const failure = contacts.error ? errorCard(contacts.error, contacts.revalidate) : undefined;
  const favorites = (contacts.data ?? [])
    .filter((contact) => contact.favorited)
    .sort((a, b) => presence(a).rank - presence(b).rank || byName(a, b))
    .slice(0, 12);

  return (
    <Widget.Gauges
      isLoading={contacts.isLoading}
      actions={
        failure?.actions ?? (
          <ActionPanel>
            <Action title="Search Contacts" icon={Icon.TwoPeople} onAction={() => launch("search-contacts")} />
          </ActionPanel>
        )
      }
    >
      {failure?.emptyState ?? (
        <Widget.EmptyState title="No Favorites" subtitle="Favorite contacts in Search Contacts with ⌘ F" />
      )}
      {!failure &&
        favorites.map((contact) => <ContactRing key={contact.id} contact={contact} onChange={contacts.revalidate} />)}
    </Widget.Gauges>
  );
}

function ContactRing({ contact, onChange }: { contact: Contact; onChange: () => void }) {
  const callAction = contactCallAction(contact);
  const { label, color } = presence(contact);
  return (
    <Widget.Gauges.Item
      id={contact.email}
      title={contact.full_name}
      value={contact.short_name}
      subtitle={label}
      icon={{ source: contact.avatar_url ?? Icon.PersonCircle, mask: Image.Mask.Circle, fallback: Icon.PersonCircle }}
      color={color}
      fraction={contact.status === "offline" ? 0 : 1}
      actions={
        <ActionPanel>
          {callAction === "start" && (
            <Action
              title={`Call ${contact.short_name}`}
              icon={Icon.Phone}
              // Ringing can outlast a widget action, so Search Contacts places the call.
              onAction={() => launch("search-contacts", { callEmail: contact.email })}
            />
          )}
          {callAction === "join" && (
            <Action
              title="Join Call"
              icon={Icon.Phone}
              onAction={() => joinCallWithFeedback(contact.email, contact.short_name).then(onChange)}
            />
          )}
          <Action.CopyToClipboard title="Copy Email" content={contact.email} />
        </ActionPanel>
      }
    />
  );
}

/** The ring's color and label. Narrow cards show only the first ring, so `rank` puts whoever you can call first. */
function presence(contact: Contact): { label: string; color: Color; rank: number } {
  const callAction = contactCallAction(contact);
  if (callAction === "start") {
    return contact.idle
      ? { label: "Idle", color: Color.Yellow, rank: 1 }
      : { label: "Online", color: Color.Green, rank: 0 };
  }
  if (contact.status === "busy") {
    return callAction === "join"
      ? { label: "In a call", color: Color.Orange, rank: 2 }
      : { label: "Busy", color: Color.SecondaryText, rank: 3 };
  }
  return { label: "Offline", color: Color.SecondaryText, rank: 4 };
}
