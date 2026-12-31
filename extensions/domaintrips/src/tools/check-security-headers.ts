import { runTool } from "../lib/api";
import { urlOf } from "../lib/input";

type Input = {
  /** The full website URL, such as https://github.com. */
  url: string;
};

/** Grades a website's HTTP security headers and lists a fix for each finding. */
export default async function tool(input: Input) {
  const response = await runTool("security-headers", { url: urlOf(input.url) });
  return response.data;
}
