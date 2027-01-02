import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  checkDeviceSignInOnce,
  clearPendingDeviceSession,
  getPendingDeviceSession,
  PendingDeviceSession,
  PRO_TRIAL_URL,
  STARTER_PACK_URL,
  startDeviceSignIn,
} from "../lib/suprsonic";

interface ConnectViewProps {
  onConnected: () => void;
}

export function ConnectView({ onConnected }: ConnectViewProps) {
  const [session, setSession] = useState<PendingDeviceSession | null>(null);
  const [isWorking, setIsWorking] = useState(false);

  const [isRestoring, setRestoring] = useState(true);
  const active = useRef<AbortController | null>(null);
  const [failure, setFailure] = useState<string>();

  useEffect(() => {
    let live = true;
    getPendingDeviceSession()
      .then((pending) => {
        if (live) setSession(pending);
      })
      .catch(() => {
        if (live) setFailure("Could not restore sign-in.");
      })
      .finally(() => {
        if (live) setRestoring(false);
      });
    return () => {
      live = false;
      active.current?.abort();
    };
  }, []);

  const check = useCallback(
    async (pending: PendingDeviceSession) => {
      if (active.current) return;
      const controller = new AbortController();
      active.current = controller;
      setIsWorking(true);
      try {
        const next = await checkDeviceSignInOnce(pending, controller.signal);
        if (controller.signal.aborted) return;
        setSession(next);
        setFailure(undefined);
        if (!next) {
          onConnected();
          await showToast({
            style: Toast.Style.Success,
            title: "Connected to Suprsonic",
          });
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setFailure(
          error instanceof Error ? error.message : "Could not verify sign-in.",
        );
        setSession(null);
      } finally {
        if (active.current === controller) {
          active.current = null;
          if (!controller.signal.aborted) setIsWorking(false);
        }
      }
    },
    [onConnected],
  );

  useEffect(() => {
    if (!session) return;
    const delay = session.expiresAtMs - Date.now();
    const expiry = setTimeout(
      () => {
        active.current?.abort();
        active.current = null;
        setIsWorking(false);
        setSession(null);
        setFailure("Sign-in expired. Start a new sign-in.");
        void getPendingDeviceSession();
      },
      Math.max(0, delay),
    );
    const poll =
      !isWorking && delay > 0
        ? setTimeout(
            () => void check(session),
            Math.max(0, (session.nextPollAtMs ?? 0) - Date.now()),
          )
        : undefined;
    return () => {
      clearTimeout(poll);
      clearTimeout(expiry);
    };
  }, [session, check, isWorking]);

  async function handleStartSignIn() {
    if (isRestoring || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setIsWorking(true);
    setSession(null);
    setFailure(undefined);
    try {
      await clearPendingDeviceSession();
      const started = await startDeviceSignIn(controller.signal);
      if (controller.signal.aborted) return;
      setSession(started);
      await open(started.verificationUrl);
    } catch (err) {
      if (!controller.signal.aborted)
        await showFailureToast(err, { title: "Could not open sign-in" });
    } finally {
      if (active.current === controller) {
        active.current = null;
        if (!controller.signal.aborted) setIsWorking(false);
      }
    }
  }

  const markdown = session
    ? [
        "# Approve Suprsonic in Your Browser",
        "",
        `Verification code: **\`${session.userCode}\`**`,
        "",
        "1. Complete sign-in or create a free account in the browser window that opened (25 free credits, no card).",
        "2. Click **Allow** to connect Raycast.",
        "3. Return here (or reopen Raycast) and your key will connect automatically.",
      ].join("\n")
    : [
        "# Connect Suprsonic",
        "",
        "Run **Scrape URL to Markdown**, **Video Transcript**, **Google Search (SERP)**, **Enrich Company**, and **Verify Email** directly from Raycast.",
        "",
        "- **25 free credits** on email confirmation (no credit card required).",
        "- Browser sign-in saves your key in Raycast and leaves your CLI key file unchanged.",
        "- **Zero charge on failed calls.**",
      ].join("\n");

  return (
    <Detail
      isLoading={isRestoring || isWorking}
      markdown={failure ? failure + "\n\n" + markdown : markdown}
      actions={
        <ActionPanel>
          {session ? (
            <>
              <Action
                title="Check Connection Now"
                icon={Icon.CheckCircle}
                onAction={() => check(session)}
              />
              <Action.OpenInBrowser
                title="Open Verification Link Again"
                url={session.verificationUrl}
              />
              <Action
                title="Start New Sign-In Link"
                icon={Icon.RotateClockwise}
                onAction={handleStartSignIn}
              />
            </>
          ) : (
            <Action
              title="Sign in in Browser (25 Free Credits)"
              icon={Icon.Globe}
              onAction={handleStartSignIn}
            />
          )}
          <Action
            title="Paste API Key in Preferences"
            icon={Icon.Key}
            onAction={openExtensionPreferences}
          />
          <Action.OpenInBrowser
            title="Start Free 7-Day Pro Trial ($0 Today)"
            url={PRO_TRIAL_URL}
          />
          <Action.OpenInBrowser
            title="Buy 500 Credits ($9 Once)"
            url={STARTER_PACK_URL}
          />
        </ActionPanel>
      }
    />
  );
}
