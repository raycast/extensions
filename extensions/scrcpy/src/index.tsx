import { Form, ActionPanel, Action, showToast, Toast } from "@raycast/api";
import { execFile } from "child_process";
import { parse } from "shell-quote";
import { isIPv4 } from "net";
import useDevices from "./use-devices";
import { getAdbDir, getScrcpyDir } from "./utils";

type Values = {
  device?: string;
  address?: string;
  size: string;
  disableAudio: boolean;
  turnScreenOff: boolean;
  stayAwake: boolean;
  hidKeyboard: boolean;
  hidMouse: boolean;
  alwaysOnTop: boolean;
  audioCodec: string;
  moreOptions: string;
};

function buildArgs(values: Values): string[] {
  const args = ["--audio-codec=" + values.audioCodec, "-m", values.size];
  const address = values.address?.trim();
  if (address) {
    const match = /^([\d.]+)(?::(\d{1,5}))?$/.exec(address);
    if (!match || !isIPv4(match[1]) || (match[2] && (+match[2] < 1 || +match[2] > 65535))) {
      throw new Error("Enter an IPv4 address and an optional port from 1 to 65535.");
    }
    args.push("--tcpip=" + address);
  } else if (values.device) {
    args.push("-s", values.device);
  }
  if (values.turnScreenOff) args.push("--turn-screen-off");
  if (values.stayAwake) args.push("--stay-awake");
  if (values.hidKeyboard) args.push("--keyboard=uhid");
  if (values.hidMouse) args.push("--mouse=uhid");
  if (values.disableAudio) args.push("--no-audio");
  if (values.alwaysOnTop) args.push("--always-on-top");
  for (const part of parse(values.moreOptions || "", (name) => "$" + name)) {
    if (typeof part !== "string")
      throw new Error("Use scrcpy arguments only. Quote values containing special characters.");
    args.push(part);
  }
  return args;
}

export default function Command() {
  const [devices, handleDeviceChange] = useDevices();

  function handleSubmit(values: Values) {
    let args: string[];
    try {
      args = buildArgs(values);
    } catch (error) {
      showToast(Toast.Style.Failure, "Invalid Options", String(error));
      return false;
    }
    if (!values.address?.trim() && values.device) handleDeviceChange({ serial: values.device });
    execFile(
      `${getScrcpyDir()}/scrcpy`,
      args,
      {
        env: {
          ...process.env,
          PATH: `${getAdbDir()}:${process.env["PATH"]}`,
        },
      },
      (err) => {
        if (err) {
          showToast({
            style: Toast.Style.Failure,
            title: "Failed to call scrcpy! Please config it in extension preference",
            message: err.message,
          });
        }
      },
    );
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Mirror!" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="device" title="Device Serial">
        {devices.map((device) => {
          if (device.default) {
            return (
              <Form.Dropdown.Section key={device.serial} title="Previous Device">
                <Form.Dropdown.Item value={device.serial} title={device.serial} />
              </Form.Dropdown.Section>
            );
          }
          return <Form.Dropdown.Item key={device.serial} value={device.serial} title={device.serial} />;
        })}
      </Form.Dropdown>

      <Form.TextField
        id="address"
        title="TCP/IP Address"
        placeholder="192.168.1.20:5555"
        info="Optional. Overrides the selected serial. Omit the port to use the default."
      />
      <Form.Dropdown id="size" title="Screen Size" storeValue>
        <Form.Dropdown.Item value="1024" title="1024" />
        <Form.Dropdown.Item value="0" title="Device size" />
      </Form.Dropdown>

      <Form.Separator />

      <Form.Description text="Advanced Options" />
      <Form.Checkbox id="disableAudio" defaultValue={true} label="Disable audio" storeValue />
      <Form.Checkbox id="turnScreenOff" defaultValue={true} label="Turn screen off" storeValue />
      <Form.Checkbox id="stayAwake" defaultValue={true} label="Stay awake" storeValue />
      <Form.Checkbox id="hidKeyboard" defaultValue={true} label="HID keyboard" storeValue />
      <Form.Checkbox id="hidMouse" defaultValue={false} label="HID mouse" storeValue />
      <Form.Checkbox id="alwaysOnTop" defaultValue={false} label="Always on top" storeValue />
      <Form.Dropdown id="audioCodec" title="Audio Codec" storeValue>
        <Form.Dropdown.Item value="opus" title="opus" />
        <Form.Dropdown.Item value="aac" title="aac" />
        <Form.Dropdown.Item value="flac" title="flac" />
        <Form.Dropdown.Item value="raw" title="raw" />
      </Form.Dropdown>

      <Form.Separator />

      <Form.TextField
        id="moreOptions"
        defaultValue=""
        title="More options"
        info="For example: `--audio-bit-rate=64K --audio-buffer=40`"
        storeValue
      />
    </Form>
  );
}
