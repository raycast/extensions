import { Action, ActionPanel, Icon, List, Toast, launchCommand, LaunchType, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useBusinesses } from "./lib/business";
import { businessCity, businessLabel, safeUrl } from "./lib/format";
import { PreferencesAction } from "./components/BusinessActions";
import { ErrorEmptyView, NoBusinessEmptyView } from "./components/ErrorView";

export default function Command() {
  const { businesses, business: current, isLoading, error, setBusiness, revalidate } = useBusinesses();

  async function choose(uuid: string, name: string) {
    await setBusiness(uuid);
    await showToast({ style: Toast.Style.Success, title: "Business Chosen", message: name });
  }

  async function open(uuid: string, command: string) {
    await setBusiness(uuid);
    try {
      await launchCommand({ name: command, type: LaunchType.UserInitiated });
    } catch (error) {
      await showFailureToast(error, { title: "Could not open the command" });
    }
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search businesses">
      {error ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : !isLoading && businesses.length === 0 ? (
        <NoBusinessEmptyView />
      ) : (
        businesses.map((item) => {
          const label = businessLabel(item);
          const website = safeUrl(item.website);
          const isCurrent = item.uuid === current?.uuid;
          return (
            <List.Item
              key={item.uuid}
              icon={isCurrent ? Icon.CheckCircle : Icon.Building}
              title={label}
              subtitle={businessCity(item)}
              keywords={[item.website ?? "", businessCity(item)].filter(Boolean)}
              accessories={isCurrent ? [{ tag: "Chosen" }] : []}
              actions={
                <ActionPanel>
                  <Action title="Choose Business" icon={Icon.CheckCircle} onAction={() => choose(item.uuid, label)} />
                  <Action
                    title="Search Reviews"
                    icon={Icon.MagnifyingGlass}
                    onAction={() => open(item.uuid, "search-reviews")}
                  />
                  <Action
                    title="Show Reviews Needing Reply"
                    icon={Icon.Reply}
                    onAction={() => open(item.uuid, "reviews-needing-reply")}
                  />
                  <Action
                    title="Show Review Summary"
                    icon={Icon.BarChart}
                    onAction={() => open(item.uuid, "review-summary")}
                  />
                  {website ? <Action.OpenInBrowser title="Open Website" url={website} /> : null}
                  <Action.CopyToClipboard title="Copy Business ID" content={item.uuid} />
                  <PreferencesAction />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
