import { Action, ActionPanel, Color, Icon, Keyboard, LaunchProps, List } from "@raycast/api";
import { useCachedPromise, withAccessToken } from "@raycast/utils";
import { useState } from "react";

import { CorsairSection, SignOutAction } from "./components/actions";
import { connectApp } from "./components/app-actions";
import { OperationsList } from "./components/OperationsList";
import { appIcon, appName, hubLinks } from "./lib/apps";
import { listApps, type CorsairAccount, type Integration } from "./lib/corsair";
import { plural } from "./lib/format";
import { corsairAuth, whoAmI } from "./lib/oauth";
import { shortcut } from "./lib/shortcuts";
import { ErrorEmptyView } from "./components/ErrorView";

function ProfileItem({ revalidate }: { revalidate: () => void }) {
  const { data: me } = useCachedPromise(whoAmI, [], { keepPreviousData: true });
  if (!me?.email && !me?.name) return null;
  return (
    <List.Item
      icon={Icon.PersonCircle}
      title={me.name ?? me.email ?? ""}
      subtitle={me.name && me.email ? me.email : undefined}
      accessories={[{ text: "Signed in" }]}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Corsair" url={hubLinks.home} icon="extension-icon.png" />
          {me.email && <Action.CopyToClipboard title="Copy Email" content={me.email} />}
          <SignOutAction />
          <CorsairSection onRefresh={revalidate} />
        </ActionPanel>
      }
    />
  );
}

function AccountItem({ account, revalidate }: { account: CorsairAccount; revalidate: () => void }) {
  const resets = account.free_credits_reset_on
    ? new Date(account.free_credits_reset_on).toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : undefined;
  return (
    <List.Item
      icon="extension-icon.png"
      title={`${account.plan ?? "Corsair"} plan`}
      subtitle={`${account.credits_left.toLocaleString()} credits left`}
      accessories={[
        { text: `${account.spent_this_month.toLocaleString()} spent this month`, icon: Icon.Coins },
        ...(resets
          ? [
              {
                text: `free credits reset ${resets}`,
                tooltip: `${account.free_credits.toLocaleString()} free, ${account.paid_credits.toLocaleString()} paid`,
              },
            ]
          : []),
      ]}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Billing" url={hubLinks.billing} icon={Icon.CreditCard} />
          <CorsairSection onRefresh={revalidate} />
        </ActionPanel>
      }
    />
  );
}

function accountsText(i: Integration) {
  const accounts = i.accounts ?? (i.account ? [i.account] : []);
  if (accounts.length === 0) return i.connected ? "Ready" : undefined;
  if (accounts.length === 1) return accounts[0].label;
  return `${accounts[0].label} +${accounts.length - 1}`;
}

function AppItem({ app, revalidate, needsSetup }: { app: Integration; revalidate: () => void; needsSetup?: boolean }) {
  const accounts = app.accounts ?? (app.account ? [app.account] : []);
  const connected = app.connected;
  if (needsSetup) {
    return (
      <List.Item
        icon={appIcon(app.id)}
        title={appName(app.id, app.name)}
        subtitle="Set up in Corsair first"
        accessories={[
          { icon: Icon.Gear, tooltip: "This app needs its sign-in set up in Corsair before it can connect" },
        ]}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser title="Set up in Corsair" url={hubLinks.apps} />
            <Action.CopyToClipboard title="Copy App ID" content={app.id} shortcut={Keyboard.Shortcut.Common.Copy} />
            <CorsairSection onRefresh={revalidate} />
          </ActionPanel>
        }
      />
    );
  }
  return (
    <List.Item
      icon={appIcon(app.id)}
      title={appName(app.id, app.name)}
      subtitle={connected ? accountsText(app) : app.on_instance ? "Not connected" : "Available to add"}
      keywords={[app.id, ...accounts.map((a) => a.label)]}
      accessories={[
        ...(accounts.length > 1
          ? [{ tag: plural(accounts.length, "account"), tooltip: accounts.map((a) => a.label).join("\n") }]
          : []),
        connected
          ? { icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Connected" }
          : { icon: { source: Icon.Plug, tintColor: Color.SecondaryText }, tooltip: "Not connected" },
      ]}
      actions={
        <ActionPanel>
          {connected ? (
            <Action.Push title="Browse Actions" icon={Icon.List} target={<OperationsList app={app.id} />} />
          ) : (
            <Action
              title={`Connect ${appName(app.id, app.name)}`}
              icon={Icon.Plug}
              onAction={() => connectApp(app.id, revalidate)}
            />
          )}
          {connected && accounts.length > 0 && (
            <Action
              title="Add Another Account"
              icon={Icon.AddPerson}
              shortcut={Keyboard.Shortcut.Common.New}
              onAction={() => connectApp(app.id, revalidate)}
            />
          )}
          {connected && (
            <Action
              title="Reconnect"
              icon={Icon.ArrowClockwise}
              shortcut={shortcut(["cmd", "shift"], "r")}
              onAction={() => connectApp(app.id, revalidate)}
            />
          )}
          <ActionPanel.Section>
            <Action.OpenInBrowser title="Manage in Corsair" url={hubLinks.apps} />
            <Action.CopyToClipboard title="Copy App ID" content={app.id} shortcut={Keyboard.Shortcut.Common.Copy} />
          </ActionPanel.Section>
          <CorsairSection onRefresh={revalidate} />
        </ActionPanel>
      }
    />
  );
}

function ManageApps(props: LaunchProps) {
  const [search, setSearch] = useState(props.fallbackText ?? "");
  const { data, isLoading, error, revalidate } = useCachedPromise(listApps, [], {
    keepPreviousData: true,
    failureToastOptions: { title: "Couldn't load your apps" },
  });
  // The catalog is in the hundreds, so Corsair searches it rather than listing it.
  const term = search.trim();
  const { data: found, isLoading: searching } = useCachedPromise(listApps, [term], {
    execute: term.length > 1,
    keepPreviousData: true,
    failureToastOptions: { title: "Couldn't search apps" },
  });

  const connected = (data?.integrations ?? [])
    .filter((i) => i.connected)
    .sort((a, b) => appName(a.id).localeCompare(appName(b.id)));
  const known = new Set(connected.map((i) => i.id));
  const notConnected = term.length > 1 ? (found?.integrations ?? []).filter((i) => !known.has(i.id)) : [];
  // A connect link finishes only apps Corsair runs the sign-in for; the rest need an OAuth app or key set up in Corsair.
  const available = notConnected.filter((i) => i.available_to_add || i.on_instance);
  const needsSetup = notConnected.filter((i) => !i.available_to_add && !i.on_instance);
  const needle = term.toLowerCase();
  const shown = needle
    ? connected.filter((i) =>
        `${i.id} ${appName(i.id, i.name)} ${(i.accounts ?? []).map((a) => a.label).join(" ")}`
          .toLowerCase()
          .includes(needle),
      )
    : connected;

  return (
    <List
      isLoading={isLoading || (term.length > 1 && searching)}
      throttle
      filtering={false}
      searchBarPlaceholder="Filter your apps, or find one to add"
      searchText={search}
      onSearchTextChange={setSearch}
    >
      {!needle && data?.corsair && (
        <List.Section title="Account">
          <ProfileItem revalidate={revalidate} />
          <AccountItem account={data.corsair} revalidate={revalidate} />
        </List.Section>
      )}
      <List.Section title="Connected" subtitle={shown.length ? String(shown.length) : undefined}>
        {shown.map((app) => (
          <AppItem key={app.id} app={app} revalidate={revalidate} />
        ))}
      </List.Section>
      <List.Section title="Add an App">
        {available.map((app) => (
          <AppItem key={app.id} app={app} revalidate={revalidate} />
        ))}
      </List.Section>
      <List.Section title="Set Up in Corsair">
        {needsSetup.map((app) => (
          <AppItem key={app.id} app={app} revalidate={revalidate} needsSetup />
        ))}
      </List.Section>
      {error && !data && <ErrorEmptyView error={error} onRetry={revalidate} />}
      {!error && !isLoading && !searching && shown.length === 0 && notConnected.length === 0 && (
        <List.EmptyView
          icon={Icon.Plug}
          title={term ? `No app called "${term}"` : "No apps connected yet"}
          description={
            term ? "Try another name, like 'linear' or 'hubspot'." : "Type an app's name to find it and connect it."
          }
        />
      )}
    </List>
  );
}

export default withAccessToken(corsairAuth)(ManageApps);
