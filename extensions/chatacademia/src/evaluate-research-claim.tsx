import { LaunchProps } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { AnalysisForm } from "./components/analysis";
import { getAnalysisTool } from "./lib/analysis-tools";
import { authorize, oauthClient } from "./lib/auth";

function Command(
  props: LaunchProps<{
    arguments: Arguments.EvaluateResearchClaim;
    launchContext?: { values?: Record<string, string> };
  }>,
) {
  const initial: Record<string, string> = props.arguments.claim ? { claim: props.arguments.claim } : {};
  return (
    <AnalysisForm
      tool={getAnalysisTool("evaluate_research_claim")}
      initialValues={{ ...initial, ...props.launchContext?.values }}
    />
  );
}

export default withAccessToken({ authorize, client: oauthClient })(Command);
