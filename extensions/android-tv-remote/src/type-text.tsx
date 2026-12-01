import { Action, ActionPanel, Clipboard, Form, Icon, Toast, closeMainWindow, showToast, Keyboard } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { UnifiedDeviceRecord, resolveActiveTv } from "./core/device-registry";
import { connectResilientRemote, deliverSmartTextToTv, openUrlOrMediaOnTv } from "./core/router";
import { RemoteKeyCode } from "./protocols/remote-v2/keycodes";
import { AtvRemoteClient, LiveTvRemoteState } from "./protocols/remote-v2/remote-client";

export default function TypeTextCommand() {
  const [activeTv, setActiveTv] = useState<UnifiedDeviceRecord | undefined>();
  const [text, setText] = useState("");
  const [submitEnterAfter, setSubmitEnterAfter] = useState(false);
  const [maskInput, setMaskInput] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const [imeState, setImeState] = useState<LiveTvRemoteState | undefined>();
  const clientRef = useRef<AtvRemoteClient | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const tv = await resolveActiveTv();
      if (!mounted) return;
      setActiveTv(tv);
      if (!tv) {
        setConnecting(false);
        return;
      }

      try {
        const { client } = await connectResilientRemote(tv, 1400);
        if (!mounted) {
          client.disconnect();
          return;
        }
        clientRef.current = client;
        setImeState({ ...client.state });
        if (client.state.fieldValue) {
          setText(client.state.fieldValue);
        }
        client.on("state", (next: LiveTvRemoteState) => {
          setImeState(next);
        });
      } catch (err) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Could not connect to TV",
          message: err instanceof Error ? err.message : String(err),
        });
      } finally {
        if (mounted) setConnecting(false);
      }
    })();

    return () => {
      mounted = false;
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
  }, []);

  async function sendPayload(payload: string, closeAfter = false) {
    if (!payload && payload !== "") return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Sending text to TV…" });
    try {
      const res = await deliverSmartTextToTv(payload, {
        pressEnter: submitEnterAfter,
        existingClient: clientRef.current,
        targetTv: activeTv,
      });
      toast.style = Toast.Style.Success;
      toast.title = "Sent to TV";
      toast.message = res.method;
      if (closeAfter) {
        await closeMainWindow();
      }
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to send text";
      toast.message = err instanceof Error ? err.message : String(err);
    }
  }

  async function handlePasteClipboard() {
    const clip = await Clipboard.readText();
    if (!clip) {
      await showToast({ style: Toast.Style.Failure, title: "Mac clipboard is empty" });
      return;
    }
    setText(clip);
    await sendPayload(clip, false);
  }

  const fieldStatusText = imeState?.imeActive
    ? `TV Text Field Active${imeState.fieldLabel ? ` (${imeState.fieldLabel})` : ""} — Instant IME Sync Ready!`
    : activeTv?.endpoints.adbPort
      ? "Wireless ADB Active — Full keyboard, password & symbol injection ready on any screen!"
      : "Tip: Click into a TV text box so the on-screen Gboard pops up first (for YouTube search, use 'Search YouTube Directly' below to skip YouTube's ABC grid!).";

  return (
    <Form
      isLoading={connecting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Text to TV" icon={Icon.CheckCircle} onSubmit={() => sendPayload(text, true)} />
          <Action
            title="Paste Mac Clipboard to TV"
            icon={Icon.Clipboard}
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            onAction={handlePasteClipboard}
          />
          <Action
            title="Search YouTube Directly on TV"
            icon={Icon.Video}
            shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
            onAction={async () => {
              if (!text.trim()) return;
              await openUrlOrMediaOnTv(text.trim(), { targetTv: activeTv });
              await closeMainWindow();
            }}
          />
          <Action
            title="Send Backspace Key"
            icon={Icon.Undo}
            shortcut={{ modifiers: ["cmd"], key: "backspace" }}
            onAction={async () => {
              await clientRef.current?.sendKey(RemoteKeyCode.KEYCODE_DEL);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description title={activeTv ? `${activeTv.name} Keyboard` : "TV Keyboard"} text={fieldStatusText} />
      {maskInput ? (
        <Form.PasswordField
          id="passwordText"
          title="Password / Secret"
          placeholder="Paste password from 1Password / Keychain…"
          value={text}
          onChange={setText}
        />
      ) : (
        <Form.TextField
          id="plainText"
          title="Text to Send"
          placeholder="Type text, email, Wi-Fi password, or search query…"
          value={text}
          onChange={setText}
        />
      )}
      <Form.Checkbox
        id="maskInput"
        label="Hide characters on Mac screen (Password mode)"
        value={maskInput}
        onChange={setMaskInput}
      />
      <Form.Checkbox
        id="submitEnterAfter"
        label="Submit Enter / Search on TV after sending"
        value={submitEnterAfter}
        onChange={setSubmitEnterAfter}
      />
    </Form>
  );
}
