import type { LaunchProps } from "@raycast/api";
import { PromptAgentForm } from "./components/prompt-agent-form";
import { useAggregateSnapshot } from "./hooks/use-aggregate-snapshot";
import { resolvePromptAgent } from "./lib/prompt-target";
import { ErrorView } from "./lib/ui";

type Props = LaunchProps<{ arguments: Arguments.PromptAgent; launchContext: { paneId?: string; targetKey?: string } }>;

export default function Command(props: Props) {
  const snapshot = useAggregateSnapshot();
  if (snapshot.error && !snapshot.data) return <ErrorView error={snapshot.error} onRetry={snapshot.revalidate} />;

  const agents = snapshot.data?.agents || [];
  const initialAgent = resolvePromptAgent(agents, props.launchContext);

  return (
    <PromptAgentForm
      agents={agents}
      initialAgentId={initialAgent?.pane_id}
      initialPrompt={props.arguments.prompt || ""}
      onSent={snapshot.revalidate}
    />
  );
}
