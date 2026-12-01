import { LaunchProps } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { AnalysisForm } from "./components/analysis";
import { getAnalysisTool } from "./lib/analysis-tools";
import { authorize, oauthClient } from "./lib/auth";

function Command(props: LaunchProps<{ launchContext?: { values?: Record<string, string> } }>) {
  const initial: Record<string, string> = {};
  return (
    <AnalysisForm
      tool={getAnalysisTool("summarize_academic_text")}
      initialValues={{ ...initial, ...props.launchContext?.values }}
    />
  );
}

export default withAccessToken({ authorize, client: oauthClient })(Command);
