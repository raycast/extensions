import { describe, expect, it } from "vitest";
import { citationKey, formatCitation, formatInTextCitation, parseName } from "../src/lib/citation";

const paper = {
  title: "Attention is all you need",
  authors: ["Ashish Vaswani", "Noam Shazeer", "Niki Parmar"],
  year: 2017,
  doi: "10.48550/arXiv.1706.03762",
  url: "https://arxiv.org/abs/1706.03762",
};

describe("parseName", () => {
  it("reads given-family, family-given and PubMed initials", () => {
    expect(parseName("Jane Q. Doe")).toEqual({ family: "Doe", given: ["Jane", "Q."] });
    expect(parseName("Doe, Jane")).toEqual({ family: "Doe", given: ["Jane"] });
    expect(parseName("Doe JQ")).toEqual({ family: "Doe", given: ["J", "Q"] });
    expect(parseName("Plato")).toEqual({ family: "Plato", given: [] });
  });
});

describe("formatCitation", () => {
  it("formats APA 7", () => {
    expect(formatCitation(paper, "apa")).toBe(
      "Vaswani, A., Shazeer, N., & Parmar, N. (2017). Attention is all you need. https://doi.org/10.48550/arXiv.1706.03762",
    );
  });
  it("formats MLA, Chicago, Harvard, IEEE and Vancouver", () => {
    expect(formatCitation(paper, "mla")).toBe('Vaswani, Ashish, et al. "Attention is all you need." 2017, doi.org/10.48550/arXiv.1706.03762.');
    expect(formatCitation(paper, "chicago")).toBe(
      'Vaswani, Ashish, Noam Shazeer, and Niki Parmar. 2017. "Attention is all you need." https://doi.org/10.48550/arXiv.1706.03762.',
    );
    expect(formatCitation(paper, "harvard")).toBe(
      "Vaswani, A., Shazeer, N. and Parmar, N. (2017) 'Attention is all you need'. Available at: https://doi.org/10.48550/arXiv.1706.03762.",
    );
    expect(formatCitation(paper, "ieee")).toBe('A. Vaswani, N. Shazeer, and N. Parmar, "Attention is all you need," 2017, doi: 10.48550/arXiv.1706.03762.');
    expect(formatCitation(paper, "vancouver")).toBe("Vaswani A, Shazeer N, Parmar N. Attention is all you need. 2017. doi:10.48550/arXiv.1706.03762");
  });
  it("formats BibTeX and RIS", () => {
    expect(formatCitation(paper, "bibtex")).toContain("@article{vaswani2017attention,");
    expect(formatCitation(paper, "bibtex")).toContain("author = {Ashish Vaswani and Noam Shazeer and Niki Parmar}");
    expect(formatCitation(paper, "ris").split("\n")).toEqual([
      "TY  - JOUR",
      "TI  - Attention is all you need",
      "AU  - Ashish Vaswani",
      "AU  - Noam Shazeer",
      "AU  - Niki Parmar",
      "PY  - 2017",
      "DO  - 10.48550/arXiv.1706.03762",
      "UR  - https://doi.org/10.48550/arXiv.1706.03762",
      "ER  - ",
    ]);
  });
  it("handles missing year, DOI and authors", () => {
    const bare = { title: "Untitled report", authors: [], year: null, doi: null, url: "https://example.org/r" };
    expect(formatCitation(bare, "apa")).toBe("(n.d.). Untitled report. https://example.org/r");
    expect(formatInTextCitation(bare)).toBe('("Untitled report", n.d.)');
    expect(citationKey(bare)).toBe("anonuntitled");
  });
  it("escapes BibTeX special characters", () => {
    expect(formatCitation({ ...paper, title: "R&D at 50%" }, "bibtex")).toContain("title = {R\\&D at 50\\%}");
  });
});

describe("formatInTextCitation", () => {
  it("uses et al. from three authors", () => {
    expect(formatInTextCitation(paper)).toBe("(Vaswani et al., 2017)");
    expect(formatInTextCitation({ ...paper, authors: ["Ashish Vaswani", "Noam Shazeer"] })).toBe("(Vaswani & Shazeer, 2017)");
  });
});
