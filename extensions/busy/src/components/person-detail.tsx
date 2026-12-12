import { Color, Icon, List } from "@raycast/api";
import type { PersonStatus } from "../lib/bookings-logic";
import type { PersonBookings } from "../lib/person-bookings";
import { Database, Membership, Person } from "../lib/store";

export const LIFECYCLE_COLOR: Record<string, Color> = {
  active: Color.Green,
  inactive: Color.Orange,
  left: Color.Red,
  unknown: Color.SecondaryText,
};

/** Color of the status dot and tags: yellow booked, gray not booked, purple on leave. */
export const STATUS_COLOR: Record<Exclude<PersonStatus["kind"], "none">, Color> = {
  booked: Color.Yellow,
  notBooked: Color.SecondaryText,
  onLeave: Color.Purple,
};

const RAW_LABELS: Record<string, string> = {
  email: "Email",
  phone: "Phone",
  phoneNumber: "Phone",
  mobile: "Mobile",
  title: "Title",
  jobTitle: "Title",
  position: "Position",
  role: "Role",
  employeeCode: "Employee Code",
  startDate: "Start Date",
  endDate: "End Date",
  isAdmin: "Admin",
};
const RAW_SKIP = new Set(["id", "displayName", "active", "workspaceId", "accountId"]);

export function PersonDetail({
  person,
  main,
  bookings,
  activeOffice,
  db,
}: {
  person: Person;
  /** The membership whose details and bookings are shown. */
  main: Membership;
  bookings: PersonBookings;
  activeOffice?: string;
  db?: Database;
}) {
  const raw = main.user.raw ?? {};
  const known = Object.entries(raw).filter(([k]) => RAW_LABELS[k]);
  const other = Object.entries(raw).filter(([k]) => !RAW_LABELS[k] && !RAW_SKIP.has(k));
  const email = typeof raw.email === "string" ? raw.email : undefined;
  const refreshed = db?.refreshedAt[main.office];

  return (
    <List.Item.Detail
      markdown={`## ${person.displayName}${person.isMe ? " (you)" : ""}`}
      metadata={
        <List.Item.Detail.Metadata>
          {person.memberships.map((m) => (
            <MembershipRow key={`${m.office}:${m.userId}`} membership={m} isActive={m.office === activeOffice} />
          ))}
          {person.previousNames.length > 0 && (
            <List.Item.Detail.Metadata.Label title="Former Names" text={person.previousNames.join(", ")} />
          )}
          {person.duplicateGroupId && (
            <List.Item.Detail.Metadata.Label title="Matched by" text="Same name in several offices" icon={Icon.Link} />
          )}
          {person.hasNameConflict && (
            <List.Item.Detail.Metadata.Label
              title="Merged Names"
              text={person.sourceNames.join(" / ")}
              icon={Icon.Warning}
            />
          )}
          <TodaySection bookings={bookings} office={main.office} />
          <List.Item.Detail.Metadata.Separator />
          {email && <List.Item.Detail.Metadata.Link title="Email" text={email} target={`mailto:${email}`} />}
          {known
            .filter(([k]) => k !== "email")
            .map(([k, v]) => (
              <List.Item.Detail.Metadata.Label key={k} title={RAW_LABELS[k]} text={formatValue(v)} />
            ))}
          {other.map(([k, v]) => (
            <List.Item.Detail.Metadata.Label key={k} title={k} text={formatValue(v)} />
          ))}
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label
            title="Data From"
            text={refreshed ? `${main.office}, ${new Date(refreshed).toLocaleString()}` : "Added by hand"}
          />
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function nowText(status: PersonStatus): string {
  switch (status.kind) {
    case "booked":
      return `${status.label} · until ${status.until}`;
    case "notBooked":
      return "Not booked";
    case "onLeave":
      return "On leave";
    case "none":
      return "—";
  }
}

function TodaySection({ bookings, office }: { bookings: PersonBookings; office: string }) {
  const Label = List.Item.Detail.Metadata.Label;
  if (bookings.kind === "missing") return null;
  const notice = (text: string, icon?: Icon) => (
    <>
      <List.Item.Detail.Metadata.Separator />
      <Label title="Today" text={text} icon={icon} />
    </>
  );
  if (bookings.kind === "error") return notice(`Could not fetch ${office}`, Icon.Warning);
  if (bookings.kind === "stale") return notice(`Bookings not updated since ${bookings.since}`, Icon.Clock);
  if (bookings.kind === "hidden") return notice(`No access to bookings in ${office}`, Icon.Lock);

  const { status } = bookings;
  return (
    <>
      <List.Item.Detail.Metadata.Separator />
      <Label title="Today" />
      <Label
        title="Now"
        text={{
          value: nowText(status),
          color: status.kind === "none" ? undefined : STATUS_COLOR[status.kind],
        }}
      />
      {bookings.timeline.map((item, i) => (
        <Label
          key={`${item.time}-${i}`}
          title={item.time}
          text={item.detail ? `${item.label} · ${item.detail}` : item.label}
          icon={item.isNow ? { source: Icon.CircleFilled, tintColor: Color.Yellow } : undefined}
        />
      ))}
      <Label
        title="Booked"
        text={
          bookings.capacityHours !== undefined
            ? `${bookings.bookedHours} of ${bookings.capacityHours} h`
            : `${bookings.bookedHours} h`
        }
      />
      <Label title="Bookings Updated" text={bookings.updated} />
      {bookings.failed && <Label title="Last Fetch" text={`Could not fetch ${office}`} icon={Icon.Warning} />}
    </>
  );
}

function MembershipRow({ membership: m, isActive }: { membership: Membership; isActive: boolean }) {
  return (
    <List.Item.Detail.Metadata.TagList title={`${m.office}${isActive ? " (active)" : ""}`}>
      <List.Item.Detail.Metadata.TagList.Item text={`User ${m.userId}`} />
      <List.Item.Detail.Metadata.TagList.Item text={m.user.lifecycle} color={LIFECYCLE_COLOR[m.user.lifecycle]} />
      {m.user.hidden && <List.Item.Detail.Metadata.TagList.Item text="hidden" color={Color.SecondaryText} />}
      {m.user.manual && <List.Item.Detail.Metadata.TagList.Item text="added by hand" color={Color.Blue} />}
    </List.Item.Detail.Metadata.TagList>
  );
}

function formatValue(value: string | number | boolean): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) return new Date(value).toLocaleString();
  return String(value);
}
