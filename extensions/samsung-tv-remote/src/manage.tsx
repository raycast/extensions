import {
  Action,
  ActionPanel,
  List,
  Form,
  getPreferenceValues,
  showToast,
  Toast,
  confirmAlert,
  useNavigation,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { devices, select, TV } from "./devices";
import { pair, close } from "./tv";
import { discover, local } from "./discovery";
function Add({
  ip = "",
  refresh,
}: {
  ip?: string;
  refresh: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [busy, setBusy] = useState(false);
  async function submit(values: { ip: string; name: string }) {
    if (busy) return;
    const host = values.ip.trim();
    if (!local(host))
      return void (await showToast({
        style: Toast.Style.Failure,
        title: "Enter a private IPv4 address",
      }));
    setBusy(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Choose Allow on your TV",
      message: "Look for Raycast TV Remote",
    });
    try {
      const tv = await pair(host, values.name.trim() || host);
      await select(tv);
      close();
      await refresh();
      toast.style = Toast.Style.Success;
      toast.title = "Paired with " + tv.name;
      toast.message = "Open Samsung TV Remote";
      pop();
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = (e as Error).message;
      toast.message = undefined;
    } finally {
      setBusy(false);
    }
  }
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Pair TV" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="ip" title="TV Address" defaultValue={ip} />
      <Form.TextField id="name" title="Nickname" placeholder="Living Room" />
      <Form.Description text="Verify the address on your TV before pairing. Select Allow for Raycast TV Remote on the TV. Only pair on a trusted network." />
    </Form>
  );
}
export default function Manage() {
  const [saved, setSaved] = useState<TV[]>([]),
    [found, setFound] = useState<string[]>([]),
    [busy, setBusy] = useState(true);
  const manual = getPreferenceValues<{ address?: string }>().address?.trim();
  async function refresh() {
    setSaved(await devices());
  }
  useEffect(() => {
    refresh();
    discover()
      .then(setFound)
      .finally(() => setBusy(false));
  }, []);
  const addresses = [
    ...new Set([...(manual ? [manual] : []), ...found]),
  ].filter((ip) => !saved.some((t) => t.ip === ip));
  return (
    <List isLoading={busy} searchBarPlaceholder="Find a Samsung TV">
      <List.Section title="Paired">
        {saved.map((tv, i) => (
          <List.Item
            key={tv.ip}
            title={tv.name}
            subtitle={tv.ip}
            accessories={i ? [] : [{ text: "Active" }]}
            actions={
              <ActionPanel>
                <Action
                  title="Use This TV"
                  onAction={async () => {
                    close();
                    await select(tv);
                    await refresh();
                    await showToast({ title: "Selected " + tv.name });
                  }}
                />
                <Action.Push
                  title="Pair Again"
                  target={<Add ip={tv.ip} refresh={refresh} />}
                />
                <Action
                  title="Forget TV"
                  style={Action.Style.Destructive}
                  onAction={async () => {
                    if (
                      await confirmAlert({ title: "Forget " + tv.name + "?" })
                    ) {
                      close();
                      await select(tv, true);
                      await refresh();
                    }
                  }}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Add a TV">
        {[...addresses, ""].map((ip) => (
          <List.Item
            key={ip}
            title={ip || "Enter IP Address"}
            subtitle={
              ip
                ? ip === manual
                  ? "From preferences"
                  : "Samsung device"
                : undefined
            }
            actions={
              <ActionPanel>
                <Action.Push
                  title="Set up TV"
                  target={<Add ip={ip} refresh={refresh} />}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
