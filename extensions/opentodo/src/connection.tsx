import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  Toast,
  openExtensionPreferences,
  showToast,
  Keyboard,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { client, message, preferences } from "./runtime";
import { signIn } from "./access";
import { browse } from "./components/actions";

export default function Connection() {
  const settings = preferences();
  const signingIn = useRef(false);
  const [waiting, setWaiting] = useState(false);
  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      const api = await client();
      const version = await api.health();
      const account = await api.account();
      return { account, version, origin: api.origin };
    },
    [],
    { onError: () => {} },
  );
  async function login() {
    if (signingIn.current) return;
    signingIn.current = true;
    setWaiting(true);
    try {
      await signIn(settings.server ?? "");
      await revalidate();
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Cloudflare sign-in failed",
        message: message(e),
      });
    } finally {
      signingIn.current = false;
      setWaiting(false);
    }
  }
  const actions = (
    <ActionPanel>
      {data && !error && (
        <Action
          title="Search Tasks"
          icon={Icon.List}
          onAction={() => browse()}
        />
      )}
      {settings.access === "browser" && (
        <Action
          title="Sign in to Cloudflare Access"
          icon={Icon.Key}
          onAction={login}
        />
      )}
      <Action
        title="Open Extension Settings"
        icon={Icon.Gear}
        onAction={openExtensionPreferences}
      />
      <Action
        title="Check Again"
        icon={Icon.ArrowClockwise}
        onAction={revalidate}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
    </ActionPanel>
  );
  return (
    <List isLoading={isLoading || waiting}>
      {error || !data ? (
        <List.EmptyView
          icon={Icon.Network}
          title={
            waiting
              ? "Complete sign-in in your browser"
              : error
                ? "Connection needs attention"
                : "Checking connection"
          }
          description={error ? message(error) : undefined}
          actions={actions}
        />
      ) : (
        <List.Section title={data.origin}>
          <List.Item
            title="Server"
            subtitle={data.version}
            icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
            actions={actions}
          />
          <List.Item
            title="Account"
            subtitle={data.account.name}
            icon={Icon.Person}
            accessories={[{ tag: data.account.scope }]}
            actions={actions}
          />
          <List.Item
            title="Connection"
            subtitle={
              {
                browser: "Cloudflare Access · Browser",
                service: "Cloudflare Access · Service Token",
                direct: "Direct, Tunnel, or Tailscale",
              }[settings.access ?? "direct"]
            }
            icon={Icon.Network}
            actions={actions}
          />
        </List.Section>
      )}
    </List>
  );
}
