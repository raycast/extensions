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
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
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

  const { isLoading: isRestoring } = usePromise(async () => {
    const pending = await getPendingDeviceSession();
    if (!pending) return null;
    setSession(pending);
    try {
      const token = await checkDeviceSignInOnce(pending);
      if (token) {
        await showToast({
          style: Toast.Style.Success,
          title: "Connected to Suprsonic",
        });
        onConnected();
      }
    } catch {
      setSession(null);
    }
    return pending;
  }, []);

  useEffect(() => {
    if (!session) return;
    let active = true;
    const timer = setInterval(async () => {
      if (!active) return;
      try {
        const token = await checkDeviceSignInOnce(session);
        if (token && active) {
          clearInterval(timer);
          await showToast({
            style: Toast.Style.Success,
            title: "Connected to Suprsonic",
          });
          onConnected();
        }
      } catch (err) {
        clearInterval(timer);
        if (active) {
          setSession(null);
          await showFailureToast(err, {
            title: "Sign-in cancelled or expired",
          });
        }
      }
    }, session.intervalSeconds * 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [session, onConnected]);

  async function handleStartSignIn() {
    setIsWorking(true);
    try {
      const started = await startDeviceSignIn();
      setSession(started);
      await open(started.verificationUrl);
      await showToast({
        style: Toast.Style.Animated,
        title: `Browser opened (code ${started.userCode})`,
        message: "Approve in your browser, then return here.",
      });
    } catch (err) {
      await showFailureToast(err, { title: "Could not start sign-in" });
    } finally {
      setIsWorking(false);
    }
  }

  async function handleCheckNow() {
    if (!session) return;
    setIsWorking(true);
    try {
      const token = await checkDeviceSignInOnce(session);
      if (token) {
        await showToast({
          style: Toast.Style.Success,
          title: "Connected to Suprsonic",
        });
        onConnected();
      } else {
        await showToast({
          style: Toast.Style.Animated,
          title: "Still waiting for browser approval",
        });
      }
    } catch (err) {
      setSession(null);
      await showFailureToast(err, { title: "Sign-in expired" });
    } finally {
      setIsWorking(false);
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
        "- **1-click browser sign-in** shares your key cleanly with `~/.config/suprsonic/key` (CLI, Python SDK, Docker, VS Code).",
        "- **Zero charge on failed calls.**",
      ].join("\n");

  return (
    <Detail
      isLoading={isRestoring || isWorking}
      markdown={markdown}
      actions={
        <ActionPanel>
          {session ? (
            <>
              <Action
                title="Check Connection Now"
                icon={Icon.CheckCircle}
                onAction={handleCheckNow}
              />
              <Action.OpenInBrowser
                title="Open Verification Link Again"
                url={session.verificationUrl}
              />
              <Action
                title="Start New Sign-In Link"
                icon={Icon.RotateClockwise}
                onAction={async () => {
                  await clearPendingDeviceSession();
                  setSession(null);
                  await handleStartSignIn();
                }}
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
            title="Buy 500 Non-Expiring Credits ($9)"
            url={STARTER_PACK_URL}
          />
        </ActionPanel>
      }
    />
  );
}
