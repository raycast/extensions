import { LaunchProps } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { AnalysisForm } from "./components/analysis";
import { getAnalysisTool } from "./lib/analysis-tools";
import { authorize, oauthClient } from "./lib/auth";

function Command(
  props: LaunchProps<{
    arguments: Arguments.BrainstormResearchQuestions;
    launchContext?: { values?: Record<string, string> };
  }>,
) {
  const initial: Record<string, string> = props.arguments.topic ? { topic: props.arguments.topic } : {};
  return (
    <AnalysisForm
      tool={getAnalysisTool("brainstorm_research_questions")}
      initialValues={{ ...initial, ...props.launchContext?.values }}
    />
  );
}

export default withAccessToken({ authorize, client: oauthClient })(Command);
