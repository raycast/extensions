import { describe, expect, it } from "vitest";
import { extractTitle, parseReferences } from "../src/lib/references";

describe("extractTitle", () => {
  it("reads APA references", () => {
    expect(extractTitle("Vaswani, A., Shazeer, N. (2017). Attention is all you need. Advances in Neural Information Processing Systems, 30.")).toBe(
      "Attention is all you need",
    );
  });
  it("reads quoted titles (MLA, IEEE)", () => {
    expect(extractTitle('[1] A. Vaswani et al., "Attention is all you need," in NeurIPS, 2017.')).toBe("Attention is all you need");
    expect(extractTitle('Doe, Jane. “Sleep and Memory in Teens.” Journal of Sleep, 2020.')).toBe("Sleep and Memory in Teens");
  });
  it("reads Harvard single quotes", () => {
    expect(extractTitle("Doe, J. 2020. 'Sleep and memory in teens', Journal of Sleep, 3(1).")).toBe("Sleep and memory in teens");
  });
  it("reads Vancouver references", () => {
    expect(extractTitle("Doe J, Roe R. Sleep and memory in teens. J Sleep. 2020;3:1-9.")).toBe("Sleep and memory in teens");
  });
  it("falls back to the whole line, capped at 150 characters", () => {
    expect(extractTitle("Deep learning for protein folding")).toBe("Deep learning for protein folding");
    expect(extractTitle("x".repeat(400))).toHaveLength(150);
  });
});

describe("parseReferences", () => {
  it("splits lines, strips numbering and removes duplicates", () => {
    expect(parseReferences("1. Deep learning for protein folding\n\n2) Deep learning for protein folding\n- Graph neural networks in chemistry")).toEqual([
      "Deep learning for protein folding",
      "Graph neural networks in chemistry",
    ]);
  });
});
