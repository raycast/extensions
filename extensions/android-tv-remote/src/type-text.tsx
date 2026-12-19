import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Form,
  Icon,
  LaunchType,
  List,
  Toast,
  closeMainWindow,
  confirmAlert,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearRecentTypedTexts,
  listRecentTypedTexts,
  recordRecentTypedText,
  resolveActiveTv,
} from "./core/device-registry";
import { connectResilientRemote, deliverSmartTextToTv, openUrlOrMediaOnTv } from "./core/router";
import { safeLaunchCommand } from "./core/safe-launch";
import { canSendLosslessKeycodes } from "./protocols/remote-v2/keycodes";
import { AtvRemoteClient, LiveTvRemoteState } from "./protocols/remote-v2/remote-client";

export default function TypeTextCommand() {
  const { data: tv, isLoading, error, revalidate } = usePromise(resolveActiveTv, []);
  const { data: recentTexts = [], revalidate: revalidateRecentTexts } = usePromise(listRecentTypedTexts, []);
  const [text, setText] = useState("");
  const [maskInput, setMaskInput] = useState(false);
  const [submitEnterAfter, setSubmitEnterAfter] = useState(false);
  const [liveSync, setLiveSync] = useState(true);
  const [liveState, setLiveState] = useState<LiveTvRemoteState | undefined>();

  const clientRef = useRef<AtvRemoteClient | null>(null);
  const syncTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastLiveSentRef = useRef("");
  const suppressLiveSyncRef = useRef(false);

  useEffect(() => {
    if (!tv) return;
    let cancelled = false;
    (async () => {
      try {
        const { client } = await connectResilientRemote(tv, 1200);
        if (cancelled) {
          client.disconnect();
          return;
        }
        clientRef.current = client;
        setLiveState({ ...client.state });
        client.on("state", (next) => {
          if (!cancelled) setLiveState(next);
        });
      } catch {
        // Fallback path in deliverSmartTextToTv will report connection errors on submit
      }
    })();

    return () => {
      cancelled = true;
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
  }, [tv]);

  // Debounced live IME sync when TV keyboard is active and Password Mode is off
  useEffect(() => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }

    if (suppressLiveSyncRef.current) {
      suppressLiveSyncRef.current = false;
      return;
    }

    if (
      !liveSync ||
      maskInput ||
      !tv ||
      !liveState?.imeActive ||
      (liveState?.fieldCounter ?? 0) <= 0 ||
      text === lastLiveSentRef.current
    ) {
      return;
    }

    if (text.length === 0 && lastLiveSentRef.current.length === 0) {
      return;
    }

    const expectedFieldCounter = liveState.fieldCounter;
    syncTimerRef.current = setTimeout(async () => {
      try {
        const client = clientRef.current;
        if (
          !client ||
          !client.isConnected ||
          !client.state.imeActive ||
          client.state.fieldCounter !== expectedFieldCounter
        ) {
          return;
        }
        await client.sendText(text, "replace");
        lastLiveSentRef.current = text;
      } catch {
        // Ignore transient keystroke failures; explicit submit reports any delivery errors
      }
    }, 140);

    return () => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [liveState?.imeActive, liveState?.fieldCounter, liveSync, maskInput, text, tv]);

  const sendPayload = useCallback(
    async (payload: string, pressEnter: boolean, opts?: { skipHistory?: boolean }) => {
      if (!tv) {
        await showToast({
          style: Toast.Style.Failure,
          title: "No Android TV paired",
          message: "Run 'Pair & Manage Android TVs' first.",
        });
        return;
      }
      if (!payload) {
        await showToast({ style: Toast.Style.Failure, title: "Nothing to send" });
        return;
      }

      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }

      const toast = await showToast({ style: Toast.Style.Animated, title: `Sending to ${tv.name}…` });
      try {
        const res = await deliverSmartTextToTv(payload, {
          pressEnter,
          existingClient: clientRef.current,
          targetTv: tv,
        });
        if (!opts?.skipHistory && !maskInput) {
          await recordRecentTypedText(payload);
          await revalidateRecentTexts();
        }
        suppressLiveSyncRef.current = true;
        lastLiveSentRef.current = "";
        setText("");
        toast.style = Toast.Style.Success;
        toast.title = pressEnter ? "Sent & submitted on TV" : "Sent text to TV";
        toast.message = res.method;
      } catch (err) {
        await showFailureToast(err, { title: "Text delivery failed" });
      }
    },
    [maskInput, revalidateRecentTexts, tv]
  );

  const handlePasteClipboard = useCallback(async () => {
    const clip = await Clipboard.readText();
    if (!clip) {
      await showToast({ style: Toast.Style.Failure, title: "Mac clipboard is empty" });
      return;
    }
    // Never write pasted clipboard secrets into recent history
    await sendPayload(clip, submitEnterAfter, { skipHistory: true });
  }, [sendPayload, submitEnterAfter]);

  const handleClearTvField = useCallback(async () => {
    if (!tv) return;
    suppressLiveSyncRef.current = true;
    lastLiveSentRef.current = "";
    setText("");
    let client = clientRef.current;
    let ownClient = false;
    try {
      if (!client || !client.isConnected) {
        client = (await connectResilientRemote(tv, 1200)).client;
        ownClient = true;
      }
      if (client.state.imeActive) {
        await client.sendText("", "replace");
      } else {
        await client.sendAction("backspace");
      }
      await showToast({ style: Toast.Style.Success, title: "Cleared TV text field" });
    } catch (err) {
      await showFailureToast(err, { title: "Could not clear TV field" });
    } finally {
      if (ownClient) {
        client?.disconnect();
      }
    }
  }, [tv]);

  const handleBackspaceTv = useCallback(async () => {
    if (!tv) return;
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    let client = clientRef.current;
    let ownClient = false;
    try {
      if (!client || !client.isConnected) {
        client = (await connectResilientRemote(tv, 1200)).client;
        ownClient = true;
      }
      await client.sendAction("backspace");
      const chars = [...text];
      if (chars.length > 0) {
        chars.pop();
        const nextDraft = chars.join("");
        suppressLiveSyncRef.current = true;
        lastLiveSentRef.current = nextDraft;
        setText(nextDraft);
      }
    } catch (err) {
      await showFailureToast(err, { title: "Backspace failed" });
    } finally {
      if (ownClient) {
        client?.disconnect();
      }
    }
  }, [text, tv]);

  const handleClearRecentHistory = useCallback(async () => {
    const confirmed = await confirmAlert({
      title: "Clear Recent Typed History?",
      message: "Remove all saved text queries from local Raycast history?",
      primaryAction: {
        title: "Clear History",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    await clearRecentTypedTexts();
    await revalidateRecentTexts();
    await showToast({ style: Toast.Style.Success, title: "Cleared recent typed history" });
  }, [revalidateRecentTexts]);

  if (error) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Load Paired TVs"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.RotateAntiClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (!isLoading && !tv) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Monitor}
          title="No Android TV Paired Yet"
          description="Pair your Android TV or Google TV first before sending text."
          actions={
            <ActionPanel>
              <Action
                title="Pair & Manage Android TVs"
                icon={Icon.Key}
                onAction={() => safeLaunchCommand({ name: "manage-tvs", type: LaunchType.UserInitiated })}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const imeOpen = Boolean(liveState?.imeActive && (liveState?.fieldCounter ?? 0) > 0);
  const losslessWarning =
    text && !imeOpen && !canSendLosslessKeycodes(text)
      ? "On-screen TV keyboard isn't open — non-ASCII or special symbols require the TV keyboard or Wireless ADB."
      : undefined;

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={`Send to ${tv?.name ?? "TV"}`}
            icon={Icon.CheckCircle}
            onSubmit={() => sendPayload(text, submitEnterAfter)}
          />
          <Action
            title="Paste Mac Clipboard Directly"
            icon={Icon.Clipboard}
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            onAction={handlePasteClipboard}
          />
          <Action
            title="Clear TV Text Field"
            icon={Icon.Trash}
            shortcut={{ modifiers: ["cmd", "shift"], key: "backspace" }}
            onAction={handleClearTvField}
          />
          <Action
            title="Send Backspace Key"
            icon={Icon.ArrowLeft}
            shortcut={{ modifiers: ["cmd"], key: "backspace" }}
            onAction={handleBackspaceTv}
          />
          {recentTexts.length > 0 && (
            <ActionPanel.Submenu
              title="Recent Typed Texts"
              icon={Icon.Clock}
              shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
            >
              {recentTexts.map((entry, idx) => (
                <Action
                  key={`${idx}-${entry}`}
                  title={entry}
                  icon={Icon.Keyboard}
                  onAction={() => {
                    if (maskInput) {
                      setMaskInput(false);
                    }
                    setText(entry);
                  }}
                />
              ))}
              <Action
                title="Clear Recent Typed History"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={handleClearRecentHistory}
              />
            </ActionPanel.Submenu>
          )}
          <Action
            title="Search YouTube on TV"
            icon={Icon.Video}
            shortcut={{ modifiers: ["cmd", "shift"], key: "y" }}
            onAction={async () => {
              if (!text.trim()) return;
              try {
                await openUrlOrMediaOnTv(text, { targetTv: tv });
                await closeMainWindow();
              } catch (err) {
                await showFailureToast(err, { title: "YouTube search failed" });
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Target TV"
        text={
          tv
            ? `${tv.name} — ${
                imeOpen
                  ? maskInput
                    ? `Password Mode (submit-only for security${liveState?.fieldLabel ? ` • ${liveState.fieldLabel}` : ""})`
                    : liveSync
                      ? `Live TV Keyboard Sync Active${liveState?.fieldLabel ? ` (${liveState.fieldLabel})` : ""}`
                      : `TV Keyboard Open${liveState?.fieldLabel ? ` (${liveState.fieldLabel})` : ""} — Ready to Send`
                  : "Keyboard closed on TV — ASCII letters/numbers/punctuation & ADB text ready"
              }`
            : "Loading active TV…"
        }
      />

      {maskInput ? (
        <Form.PasswordField
          id="tv-password"
          title="Password / Secret"
          placeholder="Enter password (hidden, never saved to history)…"
          value={text}
          onChange={setText}
          error={losslessWarning}
          autoFocus
        />
      ) : (
        <Form.TextField
          id="tv-text"
          title="Text to Type"
          placeholder="Search movies, emails, Wi-Fi keys, or URLs…"
          value={text}
          onChange={setText}
          error={losslessWarning}
          autoFocus
        />
      )}

      <Form.Checkbox
        id="live-sync"
        label="Live-sync keystrokes while TV keyboard is open (disabled in Password Mode)"
        value={liveSync}
        onChange={setLiveSync}
      />
      <Form.Checkbox
        id="mask-input"
        label="Password mode (mask characters & skip history)"
        value={maskInput}
        onChange={setMaskInput}
      />
      <Form.Checkbox
        id="submit-enter"
        label="Press Enter / Search on TV after sending"
        value={submitEnterAfter}
        onChange={setSubmitEnterAfter}
      />
    </Form>
  );
}
