import { LaunchProps } from "@raycast/api";
import { AnswerView } from "./shared";
import { regionKey } from "./lumantir";

export default function Command(props: LaunchProps<{ arguments: { region: string } }>) {
  const region = props.arguments.region.trim();
  return (
    <AnswerView
      navigationTitle={`Lumantir · watching ${region}`}
      cacheKey={`watch:${regionKey(region)}`}
      run={async (lm) => ({ type: "report", report: await lm.watch(region) })}
    />
  );
}
