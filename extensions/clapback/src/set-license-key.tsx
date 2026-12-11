// Set License Key: paste the key from the thanks page after paying, or arrive here from its Open in Raycast button
// (the key comes in launchContext and is checked right away).

import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Icon,
  type LaunchProps,
  Toast,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { activateLicense, getLicenseKey, looksLikeKey, openSubscription, removeLicense, upgradeUrl } from "./license";

export default function Command(props: LaunchProps<{ launchContext?: { key?: string } }>) {
  return <LicenseForm initialKey={props.launchContext?.key} />;
}

export function LicenseForm({ initialKey, onDone }: { initialKey?: string; onDone?: () => void }) {
  const [key, setKey] = useState(initialKey ?? "");
  const [saved, setSaved] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const { pop } = useNavigation();

  useEffect(() => {
    getLicenseKey().then(setSaved);
    if (initialKey && looksLikeKey(initialKey)) submit(initialKey);
  }, []);

  async function submit(k: string) {
    if (!looksLikeKey(k)) {
      await showToast({
        style: Toast.Style.Failure,
        title: "That doesn't look like a key",
        message: "Keys start with cbr_.",
      });
      return;
    }
    setBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Checking your key…" });
    try {
      await activateLicense(k);
      toast.style = Toast.Style.Success;
      toast.title = "You're unlimited";
      setSaved(k.trim());
      setDone(true);
      if (onDone) {
        onDone();
        pop();
      }
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = "Key not accepted";
      toast.message = e instanceof Error ? e.message : String(e);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Detail
        markdown={`# You're unlimited 🎉\n\nClapback for Raycast is active on this Mac. Make memes with **Make Meme from Screenshot** or **Make Meme from Clipboard**.`}
        actions={
          <ActionPanel>
            <Action title="Manage Subscription" icon={Icon.CreditCard} onAction={openSubscription} />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save License Key" icon={Icon.Key} onSubmit={() => submit(key)} />
          <Action.OpenInBrowser title="Get Clapback for Raycast" icon={Icon.Star} url={upgradeUrl()} />
          {saved ? (
            <>
              <Action title="Manage Subscription" icon={Icon.CreditCard} onAction={openSubscription} />
              <Action
                title="Remove License Key"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={async () => {
                  await removeLicense();
                  setSaved(undefined);
                  await showToast({ style: Toast.Style.Success, title: "License key removed from this Mac" });
                }}
              />
            </>
          ) : null}
        </ActionPanel>
      }
    >
      <Form.Description
        text={
          saved
            ? "A license key is saved on this Mac. Paste a different one to replace it."
            : "Paste the key from the page you saw after paying ($9.99/month, unlimited memes, up to 3 Macs)."
        }
      />
      <Form.TextField id="key" title="License Key" placeholder="cbr_…" value={key} onChange={setKey} />
    </Form>
  );
}
