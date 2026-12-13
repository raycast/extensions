import { Action, ActionPanel, Clipboard, Form, Icon, Toast, closeMainWindow, showToast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { resolveActiveTv } from "./core/device-registry";
import { connectResilientRemote, deliverSmartTextToTv, openUrlOrMediaOnTv } from "./core/router";
import { RemoteKeyCode } from "./protocols/remote-v2/keycodes";
import { AtvRemoteClient, LiveTvRemoteState } from "./protocols/remote-v2/remote-client";

export default function TypeTextCommand() {
  const { data: activeTv, isLoading: loadingTv } = usePromise(resolveActiveTv);
  const [text, setText] = useState("");
  const [submitEnterAfter, setSubmitEnterAfter] = useState(false);
  const [maskInput, setMaskInput] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [imeState, setImeState] = useState<LiveTvRemoteState | undefined>();
  const clientRef = useRef<AtvRemoteClient | null>(null);

  useEffect(() => {
    if (!activeTv) return;
    let mounted = true;
    setConnecting(true);

    (async () => {
      try {
        const { client } = await connectResilientRemote(activeTv, 1400);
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
          if (mounted) setImeState(next);
        });
      } catch (err) {
        if (mounted) {
          await showFailureToast(err, { title: "Could not connect to TV" });
        }
      } finally {
        if (mounted) setConnecting(false);
      }
    })();

    return () => {
      mounted = false;
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
  }, [activeTv]);

  async function sendPayload(payload: string, closeAfter = false) {
    const canClearActiveIme = Boolean(imeState?.imeActive && (imeState.fieldCounter ?? 0) > 0);
    if (payload === "" && !canClearActiveIme) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Enter text to send",
        message: "Or focus a text field on your TV first to clear its contents.",
      });
      return;
    }

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: payload === "" ? "Clearing TV field…" : "Sending text to TV…",
    });
    try {
      const res = await deliverSmartTextToTv(payload, {
        pressEnter: payload === "" ? false : submitEnterAfter,
        existingClient: clientRef.current,
        targetTv: activeTv,
      });
      toast.style = Toast.Style.Success;
      toast.title = payload === "" ? "Cleared TV field" : "Sent to TV";
      toast.message = res.method;
      if (closeAfter) {
        await closeMainWindow();
      }
    } catch (err) {
      await showFailureToast(err, { title: "Failed to send text" });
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
      isLoading={loadingTv || connecting}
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
            shortcut={{ modifiers: ["cmd", "shift"], key: "y" }}
            onAction={async () => {
              if (!text.trim()) return;
              try {
                await openUrlOrMediaOnTv(text.trim(), { targetTv: activeTv });
                await closeMainWindow();
              } catch (err) {
                await showFailureToast(err, { title: "Could not search YouTube on TV" });
              }
            }}
          />
          <Action
            title="Send Backspace Key"
            icon={Icon.Undo}
            shortcut={{ modifiers: ["cmd"], key: "backspace" }}
            onAction={async () => {
              try {
                if (!clientRef.current?.isConnected) {
                  throw new Error("TV Remote is not connected.");
                }
                await clientRef.current.sendKey(RemoteKeyCode.KEYCODE_DEL);
              } catch (err) {
                await showFailureToast(err, { title: "Failed to send Backspace" });
              }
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
