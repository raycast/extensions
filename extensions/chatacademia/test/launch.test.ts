import { describe, expect, it } from "vitest";
import { launchText } from "../src/lib/launch";

describe("launchText", () => {
  it("drops the command's own name typed in root search", () => {
    expect(launchText("Search Papers", "Search Papers")).toBe("");
    expect(launchText("search pap", "Search Papers")).toBe("");
    expect(launchText("  verify  ", "Verify Citations")).toBe("");
  });
  it("keeps real queries", () => {
    expect(launchText("sleep and memory", "Search Papers")).toBe("sleep and memory");
    expect(launchText("Search Papers on sleep", "Search Papers")).toBe("Search Papers on sleep");
  });
  it("handles missing text", () => {
    expect(launchText(undefined, "Search Papers")).toBe("");
  });
});

import { buildAnalysisArguments, getAnalysisTool } from "../src/lib/analysis-tools";

describe("topic defaults to the question", () => {
  it("sends the question as topic when the topic is empty", () => {
    const tool = getAnalysisTool("refine_research_question")!;
    const { args, errors } = buildAnalysisArguments(tool, { topic: "", question: "Does screen time affect sleep?" });
    expect(errors).toEqual({});
    expect(args.topic).toBe("Does screen time affect sleep?");
  });
  it("keeps an explicit topic", () => {
    const tool = getAnalysisTool("refine_research_question")!;
    expect(buildAnalysisArguments(tool, { topic: "Sleep", question: "Q?" }).args.topic).toBe("Sleep");
  });
});
