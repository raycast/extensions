import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Keyboard,
  LocalStorage,
  Toast,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { IstharaError, resendOtp, sendOtp, verifyOtp } from "../lib/api";
import { showError } from "../lib/errors";
import { Session, getDeviceId, saveSession } from "../lib/session";

const OTP = /^\d{4,6}$/;
const SENT_KEY = "otpSent";
const COOLDOWN = 2 * 60_000;

function masked(m: string) {
  return `+91 ${m.slice(0, 2)}••• •••${m.slice(-2)}`;
}

/**
 * Raycast's first-run screen asks for the mobile number (a required preference). The OTP changes every time,
 * so it can't live there: this form asks for it. The OTP goes only to api.isthara.com and is never stored.
 */
export function OtpForm({ mobile, onLoggedIn }: { mobile: string; onLoggedIn: (s: Session) => void }) {
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  // Stops a second ⌘↵ or ⌘R from sending another request while one is on its way.
  const busy = useRef(false);
  const [sent, setSent] = useState(false);
  const started = useRef(false);

  // Send the OTP as soon as the form opens, unless one went to this number in the last two minutes.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const last = JSON.parse((await LocalStorage.getItem<string>(SENT_KEY)) ?? "null") as {
        mobile: string;
        at: number;
      } | null;
      if (last?.mobile === mobile && Date.now() - last.at < COOLDOWN) return setSent(true);
      await send(false);
    })();
  }, [mobile]);

  async function send(again: boolean) {
    if (busy.current) return;
    busy.current = true;
    setBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: again ? "Sending OTP again" : "Sending OTP" });
    try {
      if (again) {
        // Isthara refuses a resend once the first OTP has expired ("OTP Expired"); a fresh login sends a new one.
        await resendOtp(mobile).catch((e) => {
          if (e instanceof IstharaError && /expired/i.test(e.message)) return sendOtp(mobile);
          throw e;
        });
      } else await sendOtp(mobile);
      await LocalStorage.setItem(SENT_KEY, JSON.stringify({ mobile, at: Date.now() }));
      setSent(true);
      toast.style = Toast.Style.Success;
      toast.title = `OTP sent to ${masked(mobile)}`;
    } catch (e) {
      toast.hide();
      await showError("Couldn't send OTP", e);
    } finally {
      busy.current = false;
      setBusy(false);
    }
  }

  async function submit() {
    if (!OTP.test(otp)) return setError("Enter the code from the SMS");
    if (busy.current) return;
    busy.current = true;
    setBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Logging in" });
    try {
      const res = await verifyOtp(mobile, otp, await getDeviceId());
      const session: Session = {
        token: res.token,
        userId: res.user.userId,
        name: res.user.fullName ?? undefined,
        mobile,
      };
      await LocalStorage.removeItem(SENT_KEY);
      await saveSession(session);
      toast.style = Toast.Style.Success;
      toast.title = session.name ? `Welcome, ${session.name.split(" ")[0]}` : "Logged in";
      onLoggedIn(session);
    } catch (e) {
      toast.hide();
      setOtp("");
      await showError("Couldn't log in", e);
    } finally {
      busy.current = false;
      setBusy(false);
    }
  }

  return (
    <Form
      isLoading={isBusy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Log in" icon={Icon.Key} onSubmit={submit} />
          <Action
            title="Resend OTP"
            icon={Icon.Repeat}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => send(true)}
          />
          <Action
            title="Change Mobile Number"
            icon={Icon.Gear}
            shortcut={Keyboard.Shortcut.Common.Edit}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      <Form.Description title="Mobile Number" text={masked(mobile)} />
      <Form.TextField
        id="otp"
        title="OTP"
        placeholder={sent ? "Code from the SMS" : "Sending…"}
        value={otp}
        error={error}
        onChange={(v) => {
          setOtp(v.replace(/\D/g, ""));
          setError(undefined);
        }}
        autoFocus
      />
    </Form>
  );
}
