import {
  Action,
  Alert,
  ActionPanel,
  List,
  Form,
  getPreferenceValues,
  showToast,
  Toast,
  confirmAlert,
  useNavigation,
} from "@raycast/api";
import { usePromise, showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { devices, select, TV, rename } from "./devices";
import { pair, close } from "./tv";
import { discover, local, tvName } from "./discovery";
function Add({
  ip = "",
  nickname = "",
  refresh,
}: {
  ip?: string;
  nickname?: string;
  refresh: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [busy, setBusy] = useState(false);
  const pairing = useRef<AbortController>(undefined);
  // Leaving the form cancels pairing so a late approval cannot change the active TV.
  useEffect(() => () => pairing.current?.abort(), []);
  async function submit(values: { ip: string; name: string }) {
    if (busy) return;
    const host = values.ip.trim();
    if (!local(host))
      return void (await showToast({
        style: Toast.Style.Failure,
        title: "Enter a private IPv4 address",
      }));
    setBusy(true);
    const { signal } = (pairing.current = new AbortController());
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Choose Allow on your TV",
      message: "Look for Raycast TV Remote",
    });
    try {
      const tv = await pair(
        host,
        values.name.trim() || (await tvName(host)),
        signal,
      );
      await select(tv);
      close();
      await refresh();
      toast.style = Toast.Style.Success;
      toast.title = "Paired with " + tv.name;
      toast.message = "Open Control Samsung TV";
      pop();
    } catch (e) {
      await toast.hide();
      if (!signal.aborted)
        await showFailureToast(e, { title: "Could not pair TV" });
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
      <Form.TextField
        id="ip"
        title="TV Address"
        placeholder="192.168.1.100"
        defaultValue={ip}
      />
      <Form.TextField
        id="name"
        title="Nickname"
        defaultValue={nickname}
        placeholder="Living Room"
      />
      <Form.Description text="Verify the address on your TV before pairing. Select Allow for Raycast TV Remote on the TV. Only pair on a trusted network." />
    </Form>
  );
}
function Rename({ tv, refresh }: { tv: TV; refresh: () => Promise<void> }) {
  const { pop } = useNavigation();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Name"
            onSubmit={async ({ name }: { name: string }) => {
              try {
                const label = name.trim() || (await tvName(tv.ip));
                // tvName returns the address when the TV cannot be reached.
                if (!name.trim() && label === tv.ip)
                  throw new Error("Turn on the TV and try again");
                await rename(tv.ip, label);
                await refresh();
                pop();
              } catch (e) {
                await showFailureToast(e, { title: "Could not rename TV" });
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="TV Name"
        defaultValue={tv.name}
        placeholder="Living Room"
      />
      <Form.Description text="Leave blank to restore the network name. This changes the label in Raycast only." />
    </Form>
  );
}
export default function Manage({ onChange }: { onChange?: () => void } = {}) {
  const manual = getPreferenceValues<Preferences>().address?.trim();
  const {
    data: saved = [],
    revalidate,
    isLoading: loadingSaved,
  } = usePromise(devices);
  const { data: names = {}, isLoading: busy } = usePromise(
    async (address: string | undefined) => {
      const ips = new Set(await discover());
      if (address) ips.add(address);
      return Object.fromEntries(
        await Promise.all(
          [...ips].map(async (ip) => [ip, await tvName(ip)] as const),
        ),
      ) as Record<string, string>;
    },
    [manual],
  );
  const found = Object.keys(names);
  async function refresh() {
    await revalidate();
    onChange?.();
  }
  const addresses = [
    ...new Set([...(manual ? [manual] : []), ...found]),
  ].filter((ip) => !saved.some((t) => t.ip === ip));
  return (
    <List
      isLoading={busy || loadingSaved}
      searchBarPlaceholder="Find a Samsung TV"
    >
      <List.Section title="Paired">
        {saved.map((tv, i) => (
          <List.Item
            key={tv.ip}
            title={
              tv.name === tv.ip || tv.name === "Samsung TV"
                ? names[tv.ip] || tv.name
                : tv.name
            }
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
                  title="Rename TV"
                  target={<Rename tv={tv} refresh={refresh} />}
                />
                <Action.Push
                  title="Pair Again"
                  target={
                    <Add nickname={tv.name} ip={tv.ip} refresh={refresh} />
                  }
                />
                <Action
                  title="Forget TV"
                  style={Action.Style.Destructive}
                  onAction={async () => {
                    if (
                      await confirmAlert({
                        primaryAction: {
                          title: "Forget TV",
                          style: Alert.ActionStyle.Destructive,
                        },
                        title: "Forget " + tv.name + "?",
                      })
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
            title={
              ip
                ? names[ip] && names[ip] !== ip
                  ? names[ip]
                  : "Samsung TV"
                : "Enter IP Address"
            }
            subtitle={ip || undefined}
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
