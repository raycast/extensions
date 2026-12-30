import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { STORE_URL, appPath, loadTools, problemOf } from "./lib/brello";
import { ProblemView } from "./components/ProblemView";
import { ToolForm } from "./components/ToolForm";

export default function SearchTools() {
  const { data, error, isLoading, revalidate } = useCachedPromise(loadTools, [], { keepPreviousData: true });

  if (error && !data) return <ProblemView problem={problemOf(error)} onRetry={revalidate} />;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search Brello Super tools">
      {(data ?? []).map((tool) => (
        <List.Item
          key={tool.name}
          title={tool.title || tool.name}
          subtitle={tool.description.split(/(?<=\.)\s+/)[0]}
          keywords={[tool.name, ...tool.name.split("_")]}
          actions={
            <ActionPanel>
              <Action.Push
                title="Choose Files and Run"
                icon={Icon.Play}
                target={<ToolForm tool={tool} navigationTitle={tool.title || tool.name} />}
              />
              <Action.Open
                title="Open Brello Super"
                target={appPath()}
                icon={Icon.AppWindow}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
              <Action
                title="Reload Tools"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
              <Action.OpenInBrowser title="About Brello Super" url={STORE_URL} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
