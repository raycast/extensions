import { useState } from "react";
import { Action, ActionPanel, Form, Icon, popToRoot, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { isFarhopEnabled } from "./farhop-backend";
import { nicknameMaxLength, normalizeNickname, SavedDevice, tagMaxLength, upsertDevice } from "./devices";
import { isRdpProfilePath } from "./devices-logic";
import {
  normalizeAnyDeskTarget,
  normalizeCustomUrl,
  normalizeHost,
  normalizePort,
  normalizeRustDeskTarget,
  normalizeSshDestination,
  normalizeUsername,
  RemoteProtocol,
} from "./protocols";

type DeviceFormValues = {
  nickname: string;
  host: string;
  port: string;
  username: string;
  rdpFile: string;
  rustdeskId: string;
  anydeskId: string;
  customUrl: string;
  tag: string;
};

export type DeviceSeed = {
  nickname?: string;
  protocol: RemoteProtocol;
  host?: string;
  port?: number;
  username?: string;
  rdpFile?: string;
  rustdeskId?: string;
  anydeskId?: string;
  customUrl?: string;
  tag?: string;
};

export function DeviceForm({
  mode,
  initial,
  seed,
  isRootCommand = false,
  onSave,
}: {
  mode: "add" | "edit";
  initial?: SavedDevice;
  seed?: DeviceSeed;
  isRootCommand?: boolean;
  onSave?: () => Promise<unknown>;
}) {
  const { pop } = useNavigation();
  const [protocol, setProtocol] = useState<RemoteProtocol>(initial?.protocol ?? seed?.protocol ?? "rdp");

  const { handleSubmit, itemProps } = useForm<DeviceFormValues>({
    initialValues: {
      nickname: initial?.nickname ?? seed?.nickname ?? "",
      host: initial?.host ?? seed?.host ?? "",
      port: initial?.port ? String(initial.port) : seed?.port ? String(seed.port) : "",
      username: initial?.username ?? seed?.username ?? "",
      rdpFile: initial?.rdpFile ?? seed?.rdpFile ?? "",
      rustdeskId: initial?.rustdeskId ?? seed?.rustdeskId ?? "",
      anydeskId: initial?.anydeskId ?? seed?.anydeskId ?? "",
      customUrl: initial?.customUrl ?? seed?.customUrl ?? "",
      tag: initial?.tag ?? seed?.tag ?? "",
    },
    validation: {
      nickname: (value) =>
        normalizeNickname(value)
          ? undefined
          : `Use 1–${nicknameMaxLength} characters: letters, numbers, spaces, . _ : -`,
      host: (value) => {
        if (!value?.trim()) return undefined;
        if (protocol === "ssh") {
          return normalizeSshDestination(value) ? undefined : "Enter a valid host, IP, or SSH alias.";
        }
        return normalizeHost(value) ? undefined : "Enter a valid IPv4, IPv6, or hostname.";
      },
      port: (value) => {
        if (!value?.trim()) return undefined;
        return normalizePort(value) ? undefined : "Enter a port between 1 and 65535.";
      },
      username: (value) => {
        if (!value?.trim()) return undefined;
        return normalizeUsername(value) ? undefined : "Invalid username.";
      },
      rustdeskId: (value) => {
        if (!value?.trim()) return undefined;
        return normalizeRustDeskTarget(value) ? undefined : "Enter a 6–12 digit RustDesk ID or host/IP.";
      },
      anydeskId: (value) => {
        if (protocol !== "anydesk" && !value?.trim()) return undefined;
        return normalizeAnyDeskTarget(value) ? undefined : "Enter a 6–12 digit AnyDesk ID or alias (e.g. office@ad).";
      },
      customUrl: (value) => {
        if (protocol !== "url" && !value?.trim()) return undefined;
        return normalizeCustomUrl(value) ? undefined : "Enter a valid remote URL (e.g. parsec://… or anydesk:…).";
      },
      rdpFile: (value) => {
        if (!value?.trim()) return undefined;
        return isRdpProfilePath(value) ? undefined : "Choose a .rdp or .rdpw profile file.";
      },
      tag: (value) =>
        !value?.trim() || value.trim().length <= tagMaxLength
          ? undefined
          : `Keep tags to ${tagMaxLength} characters or fewer.`,
    },
    async onSubmit(formValues) {
      let saved;
      try {
        saved = await upsertDevice({
          nickname: formValues.nickname,
          protocol,
          host: formValues.host,
          port: formValues.port,
          username: formValues.username,
          rdpFile: formValues.rdpFile,
          rustdeskId: formValues.rustdeskId,
          anydeskId: formValues.anydeskId,
          customUrl: formValues.customUrl,
          tag: formValues.tag,
          previousNickname: mode === "edit" ? initial?.nickname : undefined,
          previousFarhopId: mode === "edit" ? initial?.farhopId : undefined,
          pinned: initial?.pinned,
        });
      } catch (caught) {
        await showFailureToast(caught, {
          title: mode === "add" ? "Could Not Save Device" : "Could Not Update Device",
        });
        return false;
      }

      await showToast({
        style: Toast.Style.Success,
        title: mode === "add" ? `Saved ${saved.nickname}` : `Updated ${saved.nickname}`,
      });

      if (onSave) {
        await onSave();
      }
      if (isRootCommand) {
        await popToRoot();
      } else {
        pop();
      }
    },
  });

  const hostField = (
    <Form.TextField title="Host / IP" placeholder="192.168.1.50 or workstation.local" {...itemProps.host} />
  );
  const rdpField = (
    <Form.TextField title=".rdp File Path" placeholder="/path/to/profile.rdp (optional)" {...itemProps.rdpFile} />
  );
  const rustdeskField = (
    <Form.TextField
      title="RustDesk ID"
      placeholder="123 456 789 or leave blank to use host"
      {...itemProps.rustdeskId}
    />
  );
  const anydeskField = (
    <Form.TextField title="AnyDesk ID / Alias" placeholder="123 456 789 or office@ad" {...itemProps.anydeskId} />
  );
  const customUrlField = (
    <Form.TextField title="Remote URL" placeholder="parsec://peer/… or https://…" {...itemProps.customUrl} />
  );
  const usernameField = <Form.TextField title="Username" placeholder="Optional (e.g. alex)" {...itemProps.username} />;
  const portField = <Form.TextField title="Port" placeholder="Optional override" {...itemProps.port} />;

  return (
    <Form
      navigationTitle={isRootCommand ? undefined : mode === "add" ? "Add Device" : "Edit Device"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={mode === "add" ? "Save Device" : "Update Device"}
            icon={mode === "add" ? Icon.Plus : Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Nickname"
        placeholder="workstation, devbox, studio…"
        info="Used in Connect to Device."
        {...itemProps.nickname}
      />
      <Form.Dropdown
        id="protocol"
        title="Default Protocol"
        value={protocol}
        onChange={(nextValue) => setProtocol(nextValue as RemoteProtocol)}
      >
        <Form.Dropdown.Item value="rdp" title="RDP (Windows App / mstsc)" />
        <Form.Dropdown.Item value="rustdesk" title="RustDesk" />
        <Form.Dropdown.Item value="anydesk" title="AnyDesk" />
        <Form.Dropdown.Item value="ssh" title="SSH" />
        <Form.Dropdown.Item value="vnc" title="VNC / Screen Sharing" />
        <Form.Dropdown.Item value="url" title="Custom URL" />
      </Form.Dropdown>

      {protocol === "url" ? (
        customUrlField
      ) : protocol === "anydesk" ? (
        <>
          {anydeskField}
          {hostField}
          {usernameField}
          {portField}
        </>
      ) : protocol === "rustdesk" ? (
        <>
          {rustdeskField}
          {hostField}
          {usernameField}
          {portField}
        </>
      ) : (
        <>
          {hostField}
          {protocol === "rdp" && rdpField}
          {usernameField}
          {portField}
        </>
      )}

      <Form.TextField
        title="Tag"
        placeholder="Optional label"
        info={`Searchable label. Max ${tagMaxLength} characters.`}
        {...itemProps.tag}
      />

      <Form.Separator />
      <Form.Description text="Optional alternate protocols (lets you launch this device multiple ways):" />
      {protocol === "url" && (
        <>
          {hostField}
          {usernameField}
          {portField}
        </>
      )}
      {protocol !== "rdp" && rdpField}
      {protocol !== "rustdesk" && rustdeskField}
      {protocol !== "anydesk" && anydeskField}
      {protocol !== "url" && customUrlField}
      <Form.Description
        text={`Stored locally in ${isFarhopEnabled() ? "Farhop" : "Raycast"}. Never enter passwords here. RDP opens with credential prompting enabled.`}
      />
    </Form>
  );
}
