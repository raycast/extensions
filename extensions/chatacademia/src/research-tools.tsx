import { Action, ActionPanel, Icon, LaunchProps, List } from "@raycast/api";
import { createDeeplink, withAccessToken } from "@raycast/utils";
import { AnalysisForm } from "./components/analysis";
import { ANALYSIS_CATEGORIES, ANALYSIS_TOOLS } from "./lib/analysis-tools";
import { authorize, oauthClient } from "./lib/auth";

type LaunchContext = { tool?: string; values?: Record<string, string> };

function ResearchTools(props: LaunchProps<{ launchContext?: LaunchContext }>) {
  const preset = props.launchContext?.tool
    ? ANALYSIS_TOOLS.find((tool) => tool.name === props.launchContext?.tool)
    : undefined;
  if (preset) return <AnalysisForm tool={preset} initialValues={props.launchContext?.values} />;

  return (
    <List searchBarPlaceholder="Search research tools">
      {ANALYSIS_CATEGORIES.map((category) => (
        <List.Section key={category} title={category}>
          {ANALYSIS_TOOLS.filter((tool) => tool.category === category).map((tool) => (
            <List.Item
              key={tool.name}
              icon={tool.icon}
              title={tool.title}
              subtitle={tool.subtitle}
              keywords={tool.name.split("_")}
              accessories={[
                {
                  text: `${tool.baseCredits}+ credits${tool.perQuestion ? " each" : ""}`,
                  tooltip: "Base credits plus model usage",
                },
              ]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Open Tool"
                    icon={Icon.Wand}
                    target={<AnalysisForm tool={tool} navigationTitle={tool.title} />}
                  />
                  <Action.CreateQuicklink
                    title="Create Quicklink"
                    quicklink={{
                      name: `ChatAcademia: ${tool.title}`,
                      link: createDeeplink({ command: "research-tools", context: { tool: tool.name } }),
                    }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

export default withAccessToken({ authorize, client: oauthClient })(ResearchTools);
