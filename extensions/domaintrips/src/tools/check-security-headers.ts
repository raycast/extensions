import { runTool } from "../lib/api";
import { checkUrl } from "../lib/input";

type Input = {
  /** The full website URL, such as https://github.com. */
  url: string;
};

/** Grades a website's HTTP security headers and lists a fix for each finding. */
export default async function tool(input: Input) {
  const checked = checkUrl(input.url);
  if (!checked.ok) throw new Error(checked.error);
  const response = await runTool("security-headers", { url: checked.value });
  return response.data;
}
