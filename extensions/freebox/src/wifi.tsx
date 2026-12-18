import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Detail,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import QRCode from "qrcode";
import { useState } from "react";
import { request } from "./client";

async function readWifi() {
  const { enabled } = await request<{ enabled: boolean }>("/wifi/config/");
  if (typeof enabled !== "boolean") throw new Error("Missing Wi-Fi status");
  return enabled;
}

export default function Wifi() {
  const { data: enabled, error, isLoading, revalidate } = usePromise(readWifi);
  const [changing, setChanging] = useState(false);
  const title = enabled ? "Disable Wi-Fi" : "Enable Wi-Fi";

  async function toggle() {
    if (changing || isLoading || enabled === undefined) return;
    const confirmed = await confirmAlert({
      title: title + "?",
      message: enabled
        ? "All wireless devices will disconnect. You may need Ethernet or the Freebox controls to turn Wi-Fi back on."
        : "Your Freebox will start accepting wireless connections.",
      primaryAction: { title, style: enabled ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default },
    });
    if (!confirmed) return;
    setChanging(true);
    try {
      await request("/wifi/config/", "PUT", { enabled: !enabled });
      await showToast({ style: Toast.Style.Success, title: enabled ? "Wi-Fi Disabled" : "Wi-Fi Enabled" });
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Confirm Wi-Fi Change",
        message: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setChanging(false);
      await revalidate();
    }
  }

  return (
    <List isLoading={isLoading || changing}>
      {!error && enabled !== undefined ? (
        <List.Item
          title="Wi-Fi"
          icon={enabled ? Icon.Wifi : Icon.WifiDisabled}
          accessories={[{ text: enabled ? "Enabled" : "Disabled" }]}
          actions={
            <ActionPanel>
              <Action
                title={title}
                onAction={toggle}
                style={enabled ? Action.Style.Destructive : Action.Style.Regular}
              />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
                shortcut={{ modifiers: ["cmd"], key: "r" }}
              />
            </ActionPanel>
          }
        />
      ) : error ? (
        <List.Item
          title="Wi-Fi Unavailable"
          subtitle={error.message}
          icon={Icon.ExclamationMark}
          actions={
            <ActionPanel>
              <Action title="Retry" onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : null}
      <List.Item
        title="Guest Wi-Fi QR Code"
        icon={Icon.BarCode}
        actions={
          <ActionPanel>
            <Action.Push title="Choose Guest Key" target={<GuestForm />} />
          </ActionPanel>
        }
      />
    </List>
  );
}

type GuestKey = { key: string; comment?: string; ssid?: string };

async function readGuestKeys(): Promise<GuestKey[]> {
  // Some firmware versions lack this endpoint. Manual entry works offline as well.
  try {
    const keys: GuestKey[] = await request<GuestKey[]>("/wifi/custom_key/");
    return keys.filter((item) => typeof item.key === "string" && item.key.length >= 8 && !/^\*+$/.test(item.key));
  } catch {
    return [];
  }
}

function escapeWifi(value: string) {
  return value.replace(/[\\;,:"]/g, "\\$&");
}

function GuestForm() {
  const { data: keys = [], isLoading } = usePromise(readGuestKeys);
  const [selected, setSelected] = useState("");
  const [ssid, setSsid] = useState("");
  const { push } = useNavigation();

  async function generate(values: { password?: string }) {
    const password = selected ? keys[Number(selected)]?.key : values.password;
    if (!ssid || Buffer.byteLength(ssid) > 32 || !password || password.length < 8 || password.length > 63) {
      await showToast({ style: Toast.Style.Failure, title: "Check Guest Network Name and WPA Key" });
      return;
    }
    try {
      const code = await QRCode.toDataURL(`WIFI:T:WPA;S:${escapeWifi(ssid)};P:${escapeWifi(password)};;`, {
        width: 640,
      });
      push(<Detail navigationTitle="Guest Wi-Fi" markdown={`![Guest Wi-Fi QR code](${code}?raycast-height=350)`} />);
    } catch {
      await showToast({ style: Toast.Style.Failure, title: "Could Not Generate QR Code" });
    }
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Show Guest Code" onSubmit={generate} />
          <Action.OpenInBrowser title="How to Create a Guest Key" url="https://assistance.free.fr/articles/1923" />
        </ActionPanel>
      }
    >
      <Form.Description text="Use a temporary, internet-only key from the Free app under Mon Wi-Fi → Wi-Fi invités. The QR code inherits the key’s access and expiry. It is generated locally." />
      {keys.length > 0 && (
        <Form.Dropdown
          id="guest"
          title="Guest Key"
          value={selected}
          storeValue={false}
          onChange={(value) => {
            setSelected(value);
            if (value) setSsid(keys[Number(value)]?.ssid ?? "");
          }}
        >
          <Form.Dropdown.Item title="Enter Manually" value="" />
          {keys.map((item, index) => (
            <Form.Dropdown.Item key={index} value={String(index)} title={item.comment || `Guest Key ${index + 1}`} />
          ))}
        </Form.Dropdown>
      )}
      <Form.TextField id="ssid" title="Network Name" placeholder="Guest SSID" value={ssid} onChange={setSsid} />
      {!selected && <Form.PasswordField id="password" title="Guest Key" storeValue={false} />}
    </Form>
  );
}
