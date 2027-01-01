import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { UpdatePlanner } from "./components/planner";
import { describeErrors, useSofa } from "./hooks";

export default function Command() {
  const sofa = useSofa();
  // The form keeps what was entered, so it is only mounted once the data is there.
  if (sofa.dataset?.families.some((family) => family.platform === "macos")) {
    return <UpdatePlanner dataset={sofa.dataset} />;
  }
  return (
    <Detail
      isLoading={sofa.isLoading}
      markdown={
        sofa.isLoading
          ? "Loading the SOFA feeds…"
          : `# Could not load the macOS feed\n\n${describeErrors(sofa.errors) || "No data"}`
      }
      actions={
        <ActionPanel>
          <Action title="Reload Feeds" icon={Icon.ArrowClockwise} onAction={sofa.reload} />
        </ActionPanel>
      }
    />
  );
}
