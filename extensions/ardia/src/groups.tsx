import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  Icon,
  List,
  confirmAlert,
  useNavigation,
  Keyboard,
  closeMainWindow,
} from "@raycast/api";
import { ErrorView } from "./error-view";
import { useCachedPromise } from "@raycast/utils";
import { act, ardia, call, faviconUrl, host, Profile } from "./lib";

type Group = {
  id: string;
  name: string;
  icon: string | null;
  color: string;
  collapsed: boolean;
  pinned: boolean;
  parent: string | null;
  window: string;
  profile: string;
  depth: number;
  tabs: string[];
};
type Tab = { id: string; window: string; url: string; title: string; customTitle: string | null };

const COLORS = ["neutral", "grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange", "none"];
const TINT: Record<string, Color> = {
  grey: Color.SecondaryText,
  blue: Color.Blue,
  red: Color.Red,
  yellow: Color.Yellow,
  green: Color.Green,
  pink: Color.Magenta,
  purple: Color.Purple,
  cyan: Color.Blue,
  orange: Color.Orange,
};

const SYMBOLS: Record<string, Icon> = {
  star: Icon.Star,
  house: Icon.House,
  folder: Icon.Folder,
  book: Icon.Book,
  bookmark: Icon.Bookmark,
  heart: Icon.Heart,
  flag: Icon.Flag,
  globe: Icon.Globe,
  gear: Icon.Gear,
  bolt: Icon.Bolt,
  cart: Icon.Cart,
  person: Icon.Person,
  envelope: Icon.Envelope,
  calendar: Icon.Calendar,
  camera: Icon.Camera,
  cloud: Icon.Cloud,
  code: Icon.Code,
  terminal: Icon.Terminal,
  lock: Icon.Lock,
  key: Icon.Key,
  tag: Icon.Tag,
  music: Icon.Music,
  play: Icon.Play,
  pin: Icon.Pin,
  link: Icon.Link,
  hammer: Icon.Hammer,
};
function groupIcon(g: { icon: string | null; color: string }) {
  const tint = TINT[g.color];
  if (g.icon?.startsWith("symbol:")) {
    const n = g.icon.slice(7).toLowerCase();
    const key = Object.keys(SYMBOLS).find((k) => n === k || n.startsWith(k + ".") || n.includes(k));
    return { source: key ? SYMBOLS[key] : Icon.Folder, tintColor: tint };
  }
  if (g.icon && g.icon !== "none") {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><text x="32" y="50" font-size="46" text-anchor="middle">${g.icon}</text></svg>`;
    return { source: "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64") };
  }
  return { source: Icon.Folder, tintColor: tint };
}

function GroupForm({ group, profiles, onDone }: { group?: Group; profiles: Profile[]; onDone: () => void }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle={group ? `Edit ${group.name}` : "New Group"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={group ? "Save" : "Create Group"}
            onSubmit={async (v: {
              name: string;
              icon: string;
              color: string;
              profile?: string;
              url?: string;
              pinned?: boolean;
            }) => {
              const args = group ? ["groups", "update", group.id] : ["groups", "create"];
              if (v.name) args.push("--name", v.name);
              if (v.icon) args.push("--icon", v.icon);
              args.push("--color", v.color);
              if (!group) {
                if (v.profile) args.push("--profile", v.profile);
                if (!v.pinned) args.push("--unpinned");
                for (const u of (v.url ?? "").split(/\s+/).filter(Boolean)) args.push("--url", u);
              }
              let ok = false;
              await act(group ? "Update group" : "Create group", async () => {
                await ardia(args);
                ok = true;
              });
              if (ok) {
                onDone();
                pop();
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Name" placeholder="Group name" defaultValue={group?.name} />
      <Form.TextField id="icon" title="Icon" placeholder="🚀, symbol:star or none" defaultValue={group?.icon ?? ""} />
      <Form.Dropdown id="color" title="Color" defaultValue={group?.color ?? "neutral"}>
        {COLORS.map((c) => (
          <Form.Dropdown.Item key={c} value={c} title={c} />
        ))}
      </Form.Dropdown>
      {!group && (
        <>
          <Form.Dropdown id="profile" title="Profile" defaultValue="default">
            {profiles.map((p) => (
              <Form.Dropdown.Item key={p.id} value={p.id} title={p.name} />
            ))}
          </Form.Dropdown>
          <Form.TextArea id="url" title="URLs" placeholder="Optional, separated by spaces or new lines" />
          <Form.Checkbox id="pinned" label="Pinned" defaultValue={true} />
        </>
      )}
    </Form>
  );
}

function GroupTabs({ group, onDone }: { group: Group; onDone: () => void }) {
  const { data, isLoading, revalidate } = useCachedPromise(
    async (groupId: string) => {
      const [tabs, groups] = await Promise.all([
        call<Tab[]>("tabs.list"),
        ardia(["groups", "--json"]).then((o) => JSON.parse(o) as Group[]),
      ]);
      return { tabs, ids: groups.find((g) => g.id === groupId)?.tabs ?? [] };
    },
    [group.id],
  );
  const tabs = (data?.tabs ?? []).filter((t) => data?.ids.includes(t.id));
  return (
    <List isLoading={isLoading} navigationTitle={group.name} searchBarPlaceholder="Search tabs in group">
      {tabs.map((t) => (
        <List.Item
          key={t.id}
          icon={faviconUrl(t.url)}
          title={t.customTitle || t.title || t.url}
          subtitle={host(t.url)}
          actions={
            <ActionPanel>
              <Action
                title="Activate Tab"
                onAction={() =>
                  act("Activate tab", async () => {
                    await call("windows.focus", { window: t.window });
                    await ardia(["tabs", "activate", t.id]);
                    await closeMainWindow();
                  })
                }
              />
              <Action.CopyToClipboard title="Copy URL" content={t.url} />
              <Action
                title="Remove from Group"
                onAction={() =>
                  act(
                    "Remove from group",
                    () => ardia(["tabs", "move", t.id, "--top"]),
                    () => {
                      revalidate();
                      onDone();
                    },
                  )
                }
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default function Command() {
  const { data, error, isLoading, revalidate } = useCachedPromise(async () => {
    const [groups, profiles] = await Promise.all([
      ardia(["groups", "--json"]).then((o) => JSON.parse(o) as Group[]),
      call<Profile[]>("profiles.list"),
    ]);
    return { groups, profiles };
  });
  const profiles = data?.profiles ?? [];
  const pname = (id: string) => profiles.find((p) => p.id === id)?.name ?? id;
  const name = (id: string | null) => data?.groups.find((g) => g.id === id)?.name;
  const run = (title: string, args: string[]) => act(title, () => ardia(args), revalidate);

  if (error && !data)
    return (
      <List>
        <ErrorView error={error} retry={revalidate} />
      </List>
    );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search tab groups"
      actions={
        <ActionPanel>
          <Action.Push
            title="New Group…"
            icon={Icon.Plus}
            target={<GroupForm profiles={profiles} onDone={revalidate} />}
          />
        </ActionPanel>
      }
    >
      {(data?.groups ?? []).map((g) => (
        <List.Item
          key={g.id}
          icon={groupIcon(g)}
          title={`${"  ".repeat(g.depth)}${g.name}`}
          subtitle={g.parent ? `in ${name(g.parent)}` : undefined}
          keywords={[pname(g.profile)]}
          accessories={[
            { text: `${g.tabs.length} tabs` },
            ...(g.pinned ? [{ icon: Icon.Pin }] : []),
            ...(g.collapsed ? [{ icon: Icon.ChevronRight }] : []),
            { tag: pname(g.profile) },
          ]}
          actions={
            <ActionPanel>
              <Action.Push title="Show Tabs" icon={Icon.List} target={<GroupTabs group={g} onDone={revalidate} />} />
              <Action.Push
                title="New Group…"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={<GroupForm profiles={profiles} onDone={revalidate} />}
              />
              <Action.Push
                title="Edit Group…"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={<GroupForm group={g} profiles={profiles} onDone={revalidate} />}
              />
              <Action
                title={g.collapsed ? "Expand" : "Collapse"}
                onAction={() =>
                  run("Toggle collapse", ["groups", "update", g.id, g.collapsed ? "--expand" : "--collapse"])
                }
              />
              <Action
                title={g.pinned ? "Unpin Group" : "Pin Group"}
                icon={Icon.Pin}
                onAction={() => run("Pin toggle", ["groups", "move", g.id, g.pinned ? "--unpin" : "--pin"])}
              />
              {g.parent && (
                <Action
                  title="Move to Top Level"
                  onAction={() => run("Move group", ["groups", "move", g.id, "--top"])}
                />
              )}
              <Action
                title="Ungroup (Keep Tabs)"
                icon={Icon.XMarkCircle}
                onAction={() => run("Ungroup", ["groups", "ungroup", g.id])}
              />
              <Action
                title="Close Group and Tabs"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                onAction={async () => {
                  if (
                    await confirmAlert({
                      title: `Close “${g.name}”?`,
                      message: `${g.tabs.length} tabs. Restorable from Recently Closed.`,
                      primaryAction: { title: "Close", style: Alert.ActionStyle.Destructive },
                    })
                  )
                    run("Close group", ["groups", "close", g.id]);
                }}
              />
              <Action
                title="Delete Group and Tabs"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={async () => {
                  if (
                    await confirmAlert({
                      title: `Delete “${g.name}”?`,
                      message: `${g.tabs.length} tabs will be deleted.`,
                      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
                    })
                  )
                    run("Delete group", ["groups", "delete", g.id]);
                }}
              />
              <Action.CopyToClipboard title="Copy Group ID" content={g.id} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
