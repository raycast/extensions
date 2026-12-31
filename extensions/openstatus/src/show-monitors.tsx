import { Action, ActionPanel, Color, Icon, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { listMonitors, monitorUrl, triggerMonitor } from "./api/client";

export default function ShowMonitors() {
  const [isShowingDetail, setIsShowingDetail] = useCachedState("show-monitor-details", false);

  const { isLoading, data } = useCachedPromise(listMonitors, [], {
    keepPreviousData: true,
    initialData: [],
  });

  return (
    <List isLoading={isLoading} isShowingDetail={isShowingDetail}>
      {data.map((monitor) => (
        <List.Item
          key={monitor.id}
          icon={{
            tooltip: monitor.active ? "Monitor is active" : "Monitor is inactive",
            value: { source: Icon.Dot, tintColor: monitor.active ? Color.Green : Color.Red },
          }}
          title={monitor.name}
          subtitle={isShowingDetail ? undefined : monitor.url}
          detail={
            <List.Item.Detail
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label title="ID" text={monitor.id} />
                  <List.Item.Detail.Metadata.Label
                    title="Name"
                    text={monitor.name}
                    icon={monitor.name ? undefined : Icon.Minus}
                  />
                  <List.Item.Detail.Metadata.Label
                    title="Description"
                    text={monitor.description}
                    icon={monitor.description ? undefined : Icon.Minus}
                  />
                  <List.Item.Detail.Metadata.Label title="Type" text={monitor.jobType} />
                  <List.Item.Detail.Metadata.Label
                    title="Periodicity"
                    text={monitor.periodicity}
                    icon={monitor.periodicity ? undefined : Icon.Minus}
                  />
                  {monitor.jobType === "http" && monitor.url ? (
                    <List.Item.Detail.Metadata.Link title="URL" text={monitor.url} target={monitor.url} />
                  ) : (
                    <List.Item.Detail.Metadata.Label
                      title="URL"
                      text={monitor.url}
                      icon={monitor.url ? undefined : Icon.Minus}
                    />
                  )}
                  {monitor.regions.length > 0 ? (
                    <List.Item.Detail.Metadata.TagList title="Regions">
                      {monitor.regions.map((region) => (
                        <List.Item.Detail.Metadata.TagList.Item key={region} text={region} />
                      ))}
                    </List.Item.Detail.Metadata.TagList>
                  ) : (
                    <List.Item.Detail.Metadata.Label title="Regions" icon={Icon.Minus} />
                  )}
                  <List.Item.Detail.Metadata.Label title="Active" icon={monitor.active ? Icon.Check : Icon.Xmark} />
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              <Action
                icon={Icon.AppWindowSidebarLeft}
                title="Toggle Details"
                onAction={() => setIsShowingDetail((show) => !show)}
              />
              <Action.OpenInBrowser title="View Monitor" url={monitorUrl(monitor.id)} />
              <Action
                icon={Icon.Hammer}
                title="Trigger Monitor Execution"
                onAction={async () => {
                  const toast = await showToast({ style: Toast.Style.Animated, title: "Triggering Run" });
                  try {
                    await triggerMonitor(monitor.id);
                    toast.style = Toast.Style.Success;
                    toast.title = "Triggered Run";
                  } catch (error) {
                    toast.style = Toast.Style.Failure;
                    toast.title = "Could not Trigger Run";
                    toast.message = error instanceof Error ? error.message : String(error);
                  }
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
