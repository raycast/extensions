import { LaunchProps } from "@raycast/api";
import { AnswerView } from "./shared";
import { routeQuestion } from "./format";

export default function Command(props: LaunchProps<{ arguments: { question: string } }>) {
  const route = routeQuestion(props.arguments.question);
  return (
    <AnswerView
      navigationTitle={`Lumantir · ${route.kind === "whatif" ? "what if" : route.kind} ${route.arg}`}
      cacheKey={`${route.kind}:${route.arg.toLowerCase()}`}
      run={async (lm) => {
        if (route.kind === "whatif") return { type: "report", report: await lm.whatif(route.arg) };
        if (route.kind === "watch") return { type: "report", report: await lm.watch(route.arg) };
        return { type: "report", report: await lm.worry(route.arg) };
      }}
    />
  );
}
