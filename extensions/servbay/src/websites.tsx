import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  List,
  Toast,
  confirmAlert,
  showToast,
  Keyboard,
} from "@raycast/api";
import { usePromise, showFailureToast } from "@raycast/utils";
import { isServBayInstalled } from "./lib/servbay";
import {
  WebsiteInfo,
  deleteWebsiteViaMcp,
  listWebsitesViaMcp,
  setWebsiteEnabledViaMcp,
} from "./lib/mcp";
import { ServBayNotInstalledView } from "./components/NotInstalledView";

function siteUrl(site: WebsiteInfo): string {
  const domain = site.domains[0] ?? "localhost";
  if (site.ssl) {
    const port =
      site.httpsPort && site.httpsPort !== 443 ? `:${site.httpsPort}` : "";
    return `https://${domain}${port}`;
  }
  const port = site.httpPort && site.httpPort !== 80 ? `:${site.httpPort}` : "";
  return `http://${domain}${port}`;
}

function typeLabel(site: WebsiteInfo): string {
  switch (site.type) {
    case "php":
      return site.phpVersion && site.phpVersion !== "DEFAULT"
        ? `PHP ${site.phpVersion}`
        : "PHP";
    case "static":
      return "Static";
    case "reverse_proxy":
      return "Reverse Proxy";
    case "redirect":
      return "Redirect";
    default:
      return site.type;
  }
}

function ServBayWebsitesCommandContent() {
  const {
    data,
    isLoading,
    error,
    revalidate: refresh,
  } = usePromise(listWebsitesViaMcp, [], {
    onError: (err) => {
      void showFailureToast(err, { title: "Failed to list websites" });
    },
  });
  const sites = data ?? [];

  const toggle = async (site: WebsiteInfo) => {
    const next = !site.enabled;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `${next ? "Enabling" : "Disabling"} ${site.name}...`,
    });
    try {
      await setWebsiteEnabledViaMcp(site.name, next);
      toast.style = Toast.Style.Success;
      toast.title = `${site.name} ${next ? "enabled" : "disabled"}`;
      await refresh();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to update website";
      toast.message = err instanceof Error ? err.message : String(err);
    }
  };

  const remove = async (site: WebsiteInfo) => {
    const confirmed = await confirmAlert({
      title: `Delete website "${site.name}"?`,
      message:
        "Removes the site config and hosts entries. Files in the document root are kept on disk.",
      primaryAction: {
        title: "Delete Website",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Deleting ${site.name}...`,
    });
    try {
      await deleteWebsiteViaMcp(site.name);
      toast.style = Toast.Style.Success;
      toast.title = `${site.name} deleted`;
      await refresh();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to delete website";
      toast.message = err instanceof Error ? err.message : String(err);
    }
  };

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search ServBay websites..."
    >
      {error && !data ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not List Websites"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.RotateClockwise}
                onAction={refresh}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Globe}
          title="No Websites"
          description="Create a website in the ServBay app and it will show up here."
        />
      )}
      {sites.map((site) => {
        const url = siteUrl(site);
        return (
          <List.Item
            key={site.name}
            icon={{
              source: Icon.Globe,
              tintColor: site.enabled ? Color.Green : Color.SecondaryText,
            }}
            title={site.name}
            subtitle={site.domains.join(", ")}
            keywords={[...site.domains, site.type]}
            accessories={[
              { tag: { value: typeLabel(site), color: Color.Blue } },
              ...(site.server ? [{ text: site.server }] : []),
              ...(site.ssl
                ? [{ icon: Icon.Lock, tooltip: "HTTPS enabled" }]
                : []),
              ...(site.enabled
                ? []
                : [{ tag: { value: "Disabled", color: Color.SecondaryText } }]),
            ]}
            actions={
              <ActionPanel>
                <ActionPanel.Section title={site.name}>
                  <Action.OpenInBrowser title="Open in Browser" url={url} />
                  <Action.CopyToClipboard title="Copy URL" content={url} />
                  {site.rootPath && (
                    <>
                      <Action.ShowInFinder
                        title="Show Root Folder in Finder"
                        path={site.rootPath}
                      />
                      <Action.CopyToClipboard
                        title="Copy Root Path"
                        content={site.rootPath}
                        shortcut={Keyboard.Shortcut.Common.CopyPath}
                      />
                    </>
                  )}
                </ActionPanel.Section>
                <ActionPanel.Section title="Manage">
                  <Action
                    title={site.enabled ? "Disable Website" : "Enable Website"}
                    icon={site.enabled ? Icon.Pause : Icon.Play}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    onAction={() => toggle(site)}
                  />
                  <Action
                    title="Refresh List"
                    icon={Icon.RotateClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={refresh}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section title="Danger Zone">
                  <Action
                    title="Delete Website"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => remove(site)}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

export default function ServBayWebsitesCommand() {
  if (!isServBayInstalled()) return <ServBayNotInstalledView />;
  return <ServBayWebsitesCommandContent />;
}
