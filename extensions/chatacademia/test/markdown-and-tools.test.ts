import { describe, expect, it } from "vitest";
import { ANALYSIS_TOOLS, buildAnalysisArguments, estimateCredits, getAnalysisTool, splitList } from "../src/lib/analysis-tools";
import { humanize, renderToolOutput, toolOutputText, truncate } from "../src/lib/markdown";

describe("renderToolOutput", () => {
  it("renders fields as sections and limitations last, hiding credits", () => {
    const markdown = renderToolOutput("Refine Research Question", {
      refinedQuestion: "Is X associated with Y?",
      alternatives: ["A?", "B?"],
      operationalDefinitions: [{ term: "X", definition: "daily use" }],
      limitations: ["AI draft"],
      creditsCharged: 18,
    });
    expect(markdown).toContain("# Refine Research Question");
    expect(markdown).toContain("## Refined question\n\nIs X associated with Y?");
    expect(markdown).toContain("- A?\n- B?");
    expect(markdown).toContain("  - Term: X");
    expect(markdown).not.toContain("18");
    expect(markdown.trim().endsWith("- AI draft")).toBe(true);
  });
  it("renders nested objects and empty values", () => {
    const markdown = renderToolOutput("T", { design: { type: "RCT", arms: 2, blinded: true }, gaps: [], missing: null });
    expect(markdown).toContain("**Type:** RCT");
    expect(markdown).toContain("**Blinded:** Yes");
    expect(markdown).toContain("## Gaps\n\n_None_");
    expect(markdown).not.toContain("Missing");
  });
  it("makes a plain text version", () => {
    expect(toolOutputText({ summary: "Short.", limitations: [] })).toBe("Summary\n\nShort.");
  });
});

describe("helpers", () => {
  it("humanizes keys and truncates", () => {
    expect(humanize("grantRequirements")).toBe("Grant requirements");
    expect(humanize("search_papers")).toBe("Search papers");
    expect(truncate("abcdef", 4)).toBe("abc…");
    expect(truncate("abc", 4)).toBe("abc");
  });
  it("splits lists on commas, semicolons and new lines", () => {
    expect(splitList("PubMed, Scopus;\nWeb of Science,")).toEqual(["PubMed", "Scopus", "Web of Science"]);
  });
});

describe("analysis tools", () => {
  it("covers the 16 ChatAcademia analysis tools once", () => {
    expect(ANALYSIS_TOOLS).toHaveLength(16);
    expect(new Set(ANALYSIS_TOOLS.map((tool) => tool.name)).size).toBe(16);
    expect(() => getAnalysisTool("nope")).toThrow("Unknown ChatAcademia tool");
  });
  it("validates required fields, numbers and lists", () => {
    const seminar = getAnalysisTool("prepare_academic_seminar");
    expect(buildAnalysisArguments(seminar, {}).errors).toMatchObject({ topic: "Required", evidence: "Required", durationMinutes: "Required" });
    expect(buildAnalysisArguments(seminar, { topic: "t", evidence: "e", audience: "a", durationMinutes: "500" }).errors.durationMinutes).toContain("5 to 180");
    const ok = buildAnalysisArguments(seminar, { topic: " t ", evidence: "e", audience: "a", durationMinutes: "45", context: "" });
    expect(ok).toEqual({ args: { topic: "t", evidence: "e", audience: "a", durationMinutes: 45 }, errors: {} });
    const extract = getAnalysisTool("extract_study_data");
    expect(buildAnalysisArguments(extract, { text: "x", fields: "a, b" }).args.fields).toEqual(["a", "b"]);
    expect(buildAnalysisArguments(extract, { text: "x", fields: Array.from({ length: 21 }, (_, i) => `f${i}`).join(",") }).errors.fields).toBe("At most 20 items");
    expect(buildAnalysisArguments(getAnalysisTool("refine_research_question"), { topic: "t", question: "q".repeat(2001) }).errors.question).toBe(
      "At most 2,000 characters",
    );
  });
  it("estimates credits", () => {
    expect(estimateCredits(getAnalysisTool("brainstorm_research_questions"), { count: 3 })).toBe("45 credits plus model usage");
    expect(estimateCredits(getAnalysisTool("review_manuscript"), {})).toBe("30 credits plus model usage");
  });
});
