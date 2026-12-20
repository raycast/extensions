import { Detail } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { loadTool, problemOf } from "../lib/brello";
import { ProblemView } from "./ProblemView";
import { ToolForm } from "./ToolForm";

/** A command for one tool: its form, or what stands in the way. */
export function ToolCommand({ name }: { name: string }) {
  const { data, error, isLoading, revalidate } = useCachedPromise(loadTool, [name], { keepPreviousData: true });
  if (data) return <ToolForm tool={data} />;
  if (error) return <ProblemView problem={problemOf(error)} onRetry={revalidate} />;
  return <Detail isLoading={isLoading} markdown="" />;
}
