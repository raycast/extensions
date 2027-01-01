import { LaunchProps } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { AnalysisForm } from "./components/analysis";
import { getAnalysisTool } from "./lib/analysis-tools";
import { authorize, oauthClient } from "./lib/auth";

function Command(
  props: LaunchProps<{
    arguments: Arguments.RefineResearchQuestion;
    launchContext?: { values?: Record<string, string> };
  }>,
) {
  const initial: Record<string, string> = props.arguments.question ? { question: props.arguments.question } : {};
  return (
    <AnalysisForm
      tool={getAnalysisTool("refine_research_question")}
      initialValues={{ ...initial, ...props.launchContext?.values }}
    />
  );
}

export default withAccessToken({ authorize, client: oauthClient })(Command);
