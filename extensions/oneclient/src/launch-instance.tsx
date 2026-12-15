import { Action, ActionPanel, Grid, Icon, LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { CreateQuickLaunch, getInstances, launch, versionLabel } from "./instances";
import { errorDetails, OneClientErrorActions } from "./oneclient";

export default function LaunchInstance({ launchContext }: LaunchProps<{ launchContext?: { folder: string } }>) {
  const { data, error, isLoading, revalidate } = usePromise(getInstances, [], {
    onError: () => {},
    onData: async (instances) => {
      const quick = instances.find((i) => i.folder_name === launchContext?.folder);
      if (quick) await launch(quick);
    },
  });

  return (
    <Grid
      columns={3}
      aspectRatio="16/9"
      fit={Grid.Fit.Fill}
      isLoading={isLoading}
      searchBarPlaceholder="Which instance?"
    >
      <Grid.EmptyView
        icon={error ? Icon.Warning : Icon.Box}
        {...(error ? errorDetails(error) : { title: "No Instances" })}
        actions={error ? <OneClientErrorActions error={error} retry={revalidate} /> : undefined}
      />
      {data?.map((instance) => (
        <Grid.Item
          key={instance.folder_name}
          content={instance.art ?? "extension-icon.png"}
          title={instance.name}
          subtitle={versionLabel(instance)}
          keywords={[instance.mc_version]}
          actions={
            <ActionPanel>
              <Action title="Launch Instance" icon={Icon.Play} onAction={() => launch(instance)} />
              <CreateQuickLaunch instance={instance} />
            </ActionPanel>
          }
        />
      ))}
    </Grid>
  );
}
