// Bevia Status: is Bevia open, which World, and how much is waiting to be read. Where this connection may open other
// Worlds, they are listed with a way to switch.

import { Action, ActionPanel, Alert, confirmAlert, Icon, type LaunchProps, List, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Gate, handoffOf, isUnpaired } from "./lib/gate";
import { BeviaError, forget, GET_BEVIA, KEYS_PLACE, tool, type Linked } from "./lib/link";
import { otherWorlds, read, statusReply, type StatusReply } from "./lib/replies";

async function load(link: Linked): Promise<{ status: StatusReply; worlds: string[]; unpaired?: boolean }> {
  try {
    const status = statusReply(await tool(link, "bevia_status", {}));
    // Not every connection may switch Worlds. One that may not simply shows no others.
    const worlds = await tool(link, "bevia_worlds", {})
      .then(otherWorlds)
      .catch(() => []);
    return { status, worlds };
  } catch (e) {
    const problem = e instanceof BeviaError ? e.message : "Bevia couldn't answer that just now.";
    return {
      status: { world: null, waiting: null, countedAt: null, publishedAt: null, hasPublished: false, problem },
      worlds: [],
      unpaired: isUnpaired(e),
    };
  }
}

const when = (iso: string | null): string => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
};

function Status({ link, recheck }: { link: Linked; recheck: () => void }) {
  const { data, isLoading, revalidate } = usePromise(load, [link]);
  const s = data?.status;

  async function open(world: string) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Opening ${world}` });
    try {
      const out = read(await tool(link, "bevia_worlds", { open: world }));
      const opened = out.ok && typeof out.payload.opened === "string";
      toast.style = opened ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = opened ? `Opening ${world}` : "Not opened";
      toast.message = opened ? "This takes about a minute." : out.ok ? out.text : out.reason;
      if (opened) recheck();
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = "Not opened";
      toast.message = e instanceof BeviaError ? e.message : undefined;
    }
  }

  async function disconnect() {
    const yes = await confirmAlert({
      title: "Disconnect Raycast from Bevia?",
      message: `Raycast forgets its key. To turn the key off in Bevia as well, open ${KEYS_PLACE}.`,
      primaryAction: { title: "Disconnect", style: Alert.ActionStyle.Destructive },
    });
    if (!yes) return;
    await forget(link);
    recheck();
  }

  const actions = (
    <ActionPanel>
      {/* Bevia no longer knows Raycast's key: back to the code screen. Status holds nothing typed. */}
      {data?.unpaired ? <Action title="Connect Again" icon={Icon.Link} onAction={recheck} /> : null}
      <Action title="Look Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
      <Action.OpenInBrowser title="Open Bevia Website" url={GET_BEVIA} />
      <Action
        title="Disconnect Raycast"
        icon={Icon.XMarkCircle}
        style={Action.Style.Destructive}
        onAction={disconnect}
      />
    </ActionPanel>
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter status">
      {s?.problem ? (
        <List.Item title="Bevia" subtitle={s.problem} icon={Icon.Warning} actions={actions} />
      ) : s ? (
        <>
          <List.Item
            title="Bevia"
            subtitle="Open"
            icon={Icon.CheckCircle}
            accessories={[{ text: "Connected to Raycast" }]}
            actions={actions}
          />
          <List.Item title="World" subtitle={s.world ?? "Not named"} icon={Icon.Globe} actions={actions} />
          <List.Item
            title="Waiting to Be Read"
            subtitle={s.waiting === null ? "Not counted" : String(s.waiting)}
            icon={Icon.Book}
            accessories={s.countedAt ? [{ text: `Counted ${when(s.countedAt)}` }] : []}
            actions={actions}
          />
          <List.Item
            title="Answers Come From"
            subtitle={
              s.hasPublished
                ? `What Bevia had read by ${when(s.publishedAt) || "its last pass"}`
                : "Nothing yet. Bevia is still on its first pass, so only Keep works."
            }
            icon={Icon.Clock}
            actions={actions}
          />
        </>
      ) : null}
      {data && data.worlds.length > 0 ? (
        <List.Section title="Other Worlds">
          {data.worlds.map((w) => (
            <List.Item
              key={w}
              title={w}
              icon={Icon.Globe}
              actions={
                <ActionPanel>
                  <Action title="Open This World" icon={Icon.Switch} onAction={() => open(w)} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}

export default function Command(props: LaunchProps) {
  // Bevia's own Connect button opens this command with a one-time value to finish connecting.
  return (
    <Gate handoff={handoffOf(props.launchContext)}>{(link, recheck) => <Status link={link} recheck={recheck} />}</Gate>
  );
}
