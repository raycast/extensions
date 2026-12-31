import { describe, it, expect, vi } from "vitest";

// Mock @raycast/api before importing article utilities.
vi.mock("@raycast/api", () => ({
  Icon: { Globe: "globe-icon" },
  Image: {},
}));

import {
  stripHtml,
  getArticleUrl,
  resolvePublishedDate,
  cleanDescription,
  formatAuthors,
  extractTags,
  getArticleIcon,
  buildDetailMarkdown,
  getArticleDate,
  FALLBACK_URL,
  DEFAULT_METADATA_PLACEHOLDER,
} from "../utils/article";
import { Article } from "../api/type";

// Helper to create a minimal article
function makeArticle(overrides: Partial<Article> = {}): Article {
  return { id: 1, titulo: "Test", url: "/test-123456", ...overrides };
}

// --- stripHtml ---

describe("stripHtml", () => {
  it("strips HTML tags", () => {
    expect(stripHtml("<p>Hello <b>world</b></p>")).toBe("Hello world");
  });

  it("decodes common HTML entities", () => {
    expect(stripHtml("Tom &amp; Jerry")).toBe("Tom & Jerry");
    expect(stripHtml("1 &lt; 2 &gt; 0")).toBe("1 < 2 > 0");
    expect(stripHtml("&quot;quoted&quot;")).toBe('"quoted"');
    expect(stripHtml("it&#39;s")).toBe("it's");
    expect(stripHtml("&apos;apos&apos;")).toBe("'apos'");
    expect(stripHtml("no&nbsp;break")).toBe("no break");
  });

  it("decodes the named accents Público writes in summaries", () => {
    expect(
      stripHtml(
        "<p>H&aacute; n&uacute;meros, &Eacute; a informa&ccedil;&atilde;o</p>",
      ),
    ).toBe("Há números, É a informação");
    expect(stripHtml("&ldquo;1.&ordf;&rdquo;")).toBe("\u201c1.ª\u201d");
  });

  it("leaves a name that is not an entity as written", () => {
    expect(stripHtml("R&foo; &constructor;")).toBe("R&foo; &constructor;");
  });

  it("handles combined tags and entities", () => {
    expect(stripHtml("<p>A &amp; B</p>")).toBe("A & B");
  });

  it("trims whitespace", () => {
    expect(stripHtml("  <br> hello  ")).toBe("hello");
  });

  it("returns empty string for empty input", () => {
    expect(stripHtml("")).toBe("");
  });

  it("passes through plain text unchanged", () => {
    expect(stripHtml("no html here")).toBe("no html here");
  });

  it("decodes decimal numeric entities, including astral emoji", () => {
    // A live Culture title arrived as "&#129323; As melhores listas...".
    expect(stripHtml("&#129323; As melhores listas")).toBe(
      "\u{1F92B} As melhores listas",
    );
    expect(stripHtml("caf&#233;")).toBe("café");
  });

  it("decodes hex numeric entities", () => {
    expect(stripHtml("&#x1F92B;")).toBe("\u{1F92B}");
    expect(stripHtml("&#xE9;")).toBe("é");
  });

  it("leaves malformed or out-of-range numeric entities as written", () => {
    // String.fromCodePoint throws RangeError past 0x10FFFF; a throw here
    // would break rendering for every command and the widget.
    expect(stripHtml("&#99999999; x")).toBe("&#99999999; x");
    expect(stripHtml("&#x110000;")).toBe("&#x110000;");
    expect(stripHtml("&#xZZ;")).toBe("&#xZZ;");
  });

  it("shows the replacement character for codes that are not characters", () => {
    // HTML parsers do the same; decoded as-is, these would be invisible.
    expect(stripHtml("a&#0;b")).toBe("a\uFFFDb");
    expect(stripHtml("a&#xD800;b")).toBe("a\uFFFDb");
    expect(stripHtml("a&#xDFFF;b")).toBe("a\uFFFDb");
    expect(stripHtml("&#xD7FF;&#xE000;")).toBe("\uD7FF\uE000");
  });

  it("does not double-decode an escaped ampersand", () => {
    // "&amp;#233;" is the literal text "&#233;", not an e-acute.
    expect(stripHtml("&amp;#233;")).toBe("&#233;");
  });

  it("decodes each entity once when a numeric one spells an ampersand", () => {
    // "&#38;lt;" is the literal text "&lt;", not a less-than sign.
    expect(stripHtml("&#38;lt;")).toBe("&lt;");
    expect(stripHtml("&#x26;amp;")).toBe("&amp;");
  });

  it("still decodes named entities alongside numeric ones", () => {
    expect(stripHtml("a &amp; b &#39;c&#39;")).toBe("a & b 'c'");
  });
});

// --- getArticleUrl ---

describe("getArticleUrl", () => {
  it("returns fullUrl if available", () => {
    const article = makeArticle({ fullUrl: "https://example.com/article" });
    expect(getArticleUrl(article)).toBe("https://example.com/article");
  });

  it("returns fallback URL if url is empty", () => {
    const article = makeArticle({ url: "" });
    expect(getArticleUrl(article)).toBe(FALLBACK_URL);
  });

  it("fixes double-protocol URLs (pthttps//)", () => {
    const article = makeArticle({
      url: "https://www.publico.pthttps//www.example.com/article",
    });
    expect(getArticleUrl(article)).toBe("https://www.example.com/article");
  });

  it("fixes double-protocol URLs (pthttps/)", () => {
    const article = makeArticle({
      url: "https://www.publico.pthttps/www.example.com/article",
    });
    expect(getArticleUrl(article)).toBe("https://www.example.com/article");
  });

  it("fixes https// without colon", () => {
    const article = makeArticle({ url: "https//www.publico.pt/article" });
    expect(getArticleUrl(article)).toBe("https://www.publico.pt/article");
  });

  it("prepends FALLBACK_URL for relative paths with leading slash", () => {
    const article = makeArticle({ url: "/noticia/test-123" });
    expect(getArticleUrl(article)).toBe(`${FALLBACK_URL}/noticia/test-123`);
  });

  it("prepends FALLBACK_URL with slash for relative paths without leading slash", () => {
    const article = makeArticle({ url: "noticia/test-123" });
    expect(getArticleUrl(article)).toBe(`${FALLBACK_URL}/noticia/test-123`);
  });

  it("passes through valid absolute publico.pt URLs", () => {
    const article = makeArticle({
      url: "https://www.publico.pt/noticia/test-123",
    });
    expect(getArticleUrl(article)).toBe(
      "https://www.publico.pt/noticia/test-123",
    );
  });
});

// --- resolvePublishedDate ---

describe("resolvePublishedDate", () => {
  it("returns formatted date from data field", () => {
    const article = makeArticle({ data: "2024-03-15T10:30:00Z" });
    const result = resolvePublishedDate(article);
    expect(result).toContain("2024");
    expect(result).not.toMatch(/Invalid|NaN/);
  });

  it("falls back to time field if data is missing", () => {
    const article = makeArticle({ time: "2024-03-15T10:30:00Z" });
    const result = resolvePublishedDate(article);
    expect(result).not.toBe(DEFAULT_METADATA_PLACEHOLDER);
  });

  it("returns placeholder for missing timestamps", () => {
    const article = makeArticle({});
    expect(resolvePublishedDate(article)).toBe(DEFAULT_METADATA_PLACEHOLDER);
  });

  it("returns placeholder for invalid date prefix 0001-01-01", () => {
    const article = makeArticle({ data: "0001-01-01T00:00:00Z" });
    expect(resolvePublishedDate(article)).toBe(DEFAULT_METADATA_PLACEHOLDER);
  });
});

// --- cleanDescription ---

describe("cleanDescription", () => {
  it("returns empty string for undefined", () => {
    expect(cleanDescription(undefined)).toBe("");
  });

  it("returns empty string for empty string", () => {
    expect(cleanDescription("")).toBe("");
  });

  it("strips 'há X horas...' prefix", () => {
    expect(cleanDescription("há 2 horas... Article text here")).toBe(
      "Article text here",
    );
  });

  it("strips 'há X dias...' prefix", () => {
    expect(cleanDescription("há 3 dias... Some content")).toBe("Some content");
  });

  it("strips 'há X semanas…' prefix with ellipsis character", () => {
    expect(cleanDescription("há 1 semana… Weekly recap")).toBe("Weekly recap");
  });

  // The two prefix patterns overlap on the accented "há": either one alone
  // strips it, so a mutation in one is masked by the other. Only mojibake
  // "hÃ¡" is unique to the first pattern and unaccented "ha" to the second;
  // these cases pin each pattern individually.
  it("strips mojibake 'hÃ¡' prefixes, which only the first pattern matches", () => {
    expect(cleanDescription("hÃ¡ 3 horas... resto")).toBe("resto");
    expect(cleanDescription("hÃ¡ 1 hora ... resto")).toBe("resto");
    expect(cleanDescription("hÃ¡ 1 dia… resto")).toBe("resto");
    expect(cleanDescription("hÃ¡ 2 dias... resto")).toBe("resto");
    expect(cleanDescription("hÃ¡ 1 semana... resto")).toBe("resto");
    expect(cleanDescription("hÃ¡ 4 semanas... resto")).toBe("resto");
    expect(cleanDescription("hÃ¡ 6 meses... resto")).toBe("resto");
    expect(cleanDescription("hÃ¡ 10 horas... resto")).toBe("resto");
  });

  it("strips unaccented 'ha' prefixes, which only the second pattern matches", () => {
    expect(cleanDescription("ha 3 horas... resto")).toBe("resto");
    expect(cleanDescription("ha 1 hora ... resto")).toBe("resto");
    expect(cleanDescription("ha 2 dias… resto")).toBe("resto");
    expect(cleanDescription("ha 1 dia... resto")).toBe("resto");
    expect(cleanDescription("ha 1 semana... resto")).toBe("resto");
    expect(cleanDescription("ha 12 meses... resto")).toBe("resto");
  });

  it("tolerates runs of whitespace inside the time phrase", () => {
    expect(cleanDescription("hÃ¡  3 horas... resto")).toBe("resto");
    expect(cleanDescription("hÃ¡ 3  horas... resto")).toBe("resto");
    expect(cleanDescription("ha  3 horas... resto")).toBe("resto");
    expect(cleanDescription("ha 3  horas... resto")).toBe("resto");
  });

  it("strips the phrase even with no space before the text", () => {
    expect(cleanDescription("hÃ¡ 1 dia…resto")).toBe("resto");
    expect(cleanDescription("ha 1 dia…resto")).toBe("resto");
  });

  it("does not treat punctuation as part of the time phrase", () => {
    expect(cleanDescription("hÃ¡ 5 dias,... resto")).toBe(
      "hÃ¡ 5 dias,... resto",
    );
    expect(cleanDescription("ha 5 dias,... resto")).toBe("ha 5 dias,... resto");
  });

  it("leaves a time phrase alone when it is not at the start", () => {
    expect(cleanDescription("Texto há 3 horas... continua")).toBe(
      "Texto há 3 horas... continua",
    );
    expect(cleanDescription("Texto hÃ¡ 3 horas... continua")).toBe(
      "Texto hÃ¡ 3 horas... continua",
    );
    expect(cleanDescription("Texto ha 3 horas... continua")).toBe(
      "Texto ha 3 horas... continua",
    );
  });

  it("passes through descriptions without time prefix", () => {
    expect(cleanDescription("Normal description text")).toBe(
      "Normal description text",
    );
  });
});

describe("summary rendering contract", () => {
  it("relies on the caller to strip markup that cleanDescription leaves", () => {
    // cleanDescription removes the "há N horas" prefix; removing tags is
    // stripHtml's job. Live opiniao items carry <em>, <p> and
    // <span style="font-family: Georgia..."> inside descricao, so
    // ArticleListItem must call both or that markup renders as text.
    expect(cleanDescription("Um <em>email</em> que me enviou")).toContain(
      "<em>",
    );
    expect(stripHtml(cleanDescription("Um <em>email</em> que me enviou"))).toBe(
      "Um email que me enviou",
    );
  });
});

// --- formatAuthors ---

describe("formatAuthors", () => {
  it("returns placeholder for undefined", () => {
    expect(formatAuthors(undefined)).toBe(DEFAULT_METADATA_PLACEHOLDER);
  });

  it("extracts nome from array of authors", () => {
    expect(
      formatAuthors([
        { nome: "Alice", name: "alice" },
        { nome: "Bob", name: "bob" },
      ]),
    ).toBe("Alice, Bob");
  });

  it("extracts nome from single author object", () => {
    expect(formatAuthors({ nome: "Alice" })).toBe("Alice");
  });

  it("falls back to name if nome is missing", () => {
    expect(formatAuthors([{ nome: "", name: "Fallback Name" }])).toBe(
      "Fallback Name",
    );
  });

  it("returns placeholder for empty array", () => {
    expect(formatAuthors([])).toBe(DEFAULT_METADATA_PLACEHOLDER);
  });

  it("returns placeholder for author with no extractable name", () => {
    expect(formatAuthors({ nome: "" })).toBe(DEFAULT_METADATA_PLACEHOLDER);
  });

  // The declared type only allows author objects, but the API has sent
  // plain strings and junk entries; formatAuthors defends against them,
  // so the casts below feed it what the wire can actually carry.
  it("accepts plain-string authors, alone and mixed with objects", () => {
    expect(formatAuthors("Solo Author" as unknown as Article["autores"])).toBe(
      "Solo Author",
    );
    expect(
      formatAuthors(["Ana", { nome: "Rui" }] as unknown as Article["autores"]),
    ).toBe("Ana, Rui");
  });

  it("skips array entries that are not author-shaped", () => {
    expect(formatAuthors([null, "Bea"] as unknown as Article["autores"])).toBe(
      "Bea",
    );
    expect(
      formatAuthors([{}, { nome: "Rui" }] as unknown as Article["autores"]),
    ).toBe("Rui");
    expect(
      formatAuthors([
        { nome: 123, name: "Xavier" },
      ] as unknown as Article["autores"]),
    ).toBe("Xavier");
    expect(
      formatAuthors([{ name: 123 }] as unknown as Article["autores"]),
    ).toBe(DEFAULT_METADATA_PLACEHOLDER);
  });

  it("spells out the placeholder text", () => {
    // Pin the literal: comparing only against the exported constant would
    // let the constant itself be emptied without a failure.
    expect(DEFAULT_METADATA_PLACEHOLDER).toBe("Not available");
    expect(FALLBACK_URL).toBe("https://www.publico.pt");
  });
});

// --- extractTags ---

describe("extractTags", () => {
  it("returns empty array for undefined", () => {
    expect(extractTags(undefined)).toEqual([]);
  });

  it("extracts string tags from array", () => {
    expect(extractTags(["politics", "economy"])).toEqual([
      "politics",
      "economy",
    ]);
  });

  it("extracts nome from tag objects", () => {
    expect(extractTags([{ nome: "Política" }, { nome: "Economia" }])).toEqual([
      "Política",
      "Economia",
    ]);
  });

  it("filters out 'undefined', 'null', and '[object Object]' strings", () => {
    expect(
      extractTags(["valid", "undefined", "null", "[object Object]"]),
    ).toEqual(["valid"]);
  });

  it("handles single string tag", () => {
    expect(extractTags("single-tag")).toEqual(["single-tag"]);
  });

  it("handles single tag object", () => {
    expect(extractTags({ nome: "TagName" })).toEqual(["TagName"]);
  });

  it("filters empty strings from results", () => {
    expect(extractTags(["", "valid", ""])).toEqual(["valid"]);
  });

  it("falls back to name, value, titulo, title fields", () => {
    expect(extractTags([{ name: "ByName" }])).toEqual(["ByName"]);
    expect(extractTags([{ value: "ByValue" }])).toEqual(["ByValue"]);
    expect(extractTags([{ titulo: "ByTitulo" }])).toEqual(["ByTitulo"]);
    expect(extractTags([{ title: "ByTitle" }])).toEqual(["ByTitle"]);
  });

  it("drops entries that are neither strings nor tag objects", () => {
    expect(extractTags([null, "x"] as unknown as Article["tags"])).toEqual([
      "x",
    ]);
    expect(extractTags([42, "x"] as unknown as Article["tags"])).toEqual(["x"]);
    expect(extractTags(42 as unknown as Article["tags"])).toEqual([]);
  });

  it("uses a meaningful custom toString, but not the default one", () => {
    expect(
      extractTags([{ toString: () => "Custom" }] as unknown as Article["tags"]),
    ).toEqual(["Custom"]);
    expect(extractTags([{}] as unknown as Article["tags"])).toEqual([]);
  });
});

// --- getArticleIcon ---

describe("getArticleIcon", () => {
  it("returns multimediaPrincipal string as source", () => {
    const article = makeArticle({
      multimediaPrincipal: "https://img.com/1.jpg",
    });
    expect(getArticleIcon(article)).toEqual({
      source: "https://img.com/1.jpg",
    });
  });

  it("returns multimediaPrincipal.src from object", () => {
    const article = makeArticle({
      multimediaPrincipal: { src: "https://img.com/2.jpg" },
    });
    expect(getArticleIcon(article)).toEqual({
      source: "https://img.com/2.jpg",
    });
  });

  it("falls back to imagem.src", () => {
    const article = makeArticle({
      imagem: { src: "https://img.com/3.jpg" },
    });
    expect(getArticleIcon(article)).toEqual({
      source: "https://img.com/3.jpg",
    });
  });

  it("returns globe icon as fallback", () => {
    const article = makeArticle({});
    const icon = getArticleIcon(article);
    expect(icon).toHaveProperty("source", "globe-icon");
    expect(icon).toHaveProperty("tintColor", "#1E90FF");
  });

  it("skips a multimediaPrincipal object without src", () => {
    const article = makeArticle({
      multimediaPrincipal: {} as never,
      imagem: { src: "https://img.com/4.jpg" },
    });
    expect(getArticleIcon(article)).toEqual({
      source: "https://img.com/4.jpg",
    });
  });

  it("ignores a non-object imagem", () => {
    const article = makeArticle({ imagem: "nope" as never });
    expect(getArticleIcon(article)).toHaveProperty("source", "globe-icon");
  });

  it("ignores media fields that are numbers or null", () => {
    expect(
      getArticleIcon(makeArticle({ multimediaPrincipal: 5 as never })),
    ).toHaveProperty("source", "globe-icon");
    expect(
      getArticleIcon(
        makeArticle({
          multimediaPrincipal: null as never,
          imagem: null as never,
        }),
      ),
    ).toHaveProperty("source", "globe-icon");
    expect(getArticleIcon(makeArticle({ imagem: 5 as never }))).toHaveProperty(
      "source",
      "globe-icon",
    );
  });
});

// --- getArticleDate ---

describe("getArticleDate", () => {
  it("parses the data timestamp", () => {
    const date = getArticleDate(
      makeArticle({ data: "2026-12-11T16:30:04+00:00" }),
    );
    expect(date?.toISOString()).toBe("2026-12-11T16:30:04.000Z");
  });

  it("falls back to the time field", () => {
    expect(
      getArticleDate(makeArticle({ time: "2026-12-11T16:30:04+00:00" })),
    ).not.toBeNull();
  });

  it("returns null for the API's 0001-01-01 no-date value", () => {
    expect(
      getArticleDate(makeArticle({ data: "0001-01-01T00:00:00" })),
    ).toBeNull();
  });

  it("returns null when there is no timestamp", () => {
    expect(getArticleDate(makeArticle())).toBeNull();
  });

  it("returns null for an unparseable timestamp", () => {
    expect(getArticleDate(makeArticle({ data: "not-a-date" }))).toBeNull();
  });
});

// --- buildDetailMarkdown ---

describe("buildDetailMarkdown", () => {
  const PHOTO = "https://imagens.publico.pt/imagens.aspx/1?tp=UH&db=&type=";

  const spacer = (width: number, height: number) =>
    `<img src="data:image/png;base64,[\\w+/=]+" width="${width}" height="${height}" align="right" />`;

  // The title line, with the invisible image that keeps its height fixed.
  const heading = (title: string) =>
    expect.stringMatching(
      new RegExp(`^## ${spacer(1, 72)}${title}<br clear="all" />$`),
    );

  it("puts the title on top and the photo right of the summary, with a gap", () => {
    const article = makeArticle({ multimediaPrincipal: PHOTO });
    const [title, photo, summary, ...rest] = buildDetailMarkdown(
      article,
      "Title",
      "Summary",
    ).split("\n\n");
    const [image, gap] = photo.split("\n");

    expect(title).toEqual(heading("Title"));
    expect(image).toBe(
      `<img src="${PHOTO}" width="120" height="80" align="right" />`,
    );
    expect(gap).toMatch(new RegExp(`^${spacer(12, 80)}$`));
    expect(summary).toBe("Summary\n");
    expect(rest).toEqual([]);
  });

  it("escapes characters that would end the image tag early", () => {
    const article = makeArticle({
      imagem: { src: 'https://img.com/a "b" <c>.jpg' },
    });
    expect(buildDetailMarkdown(article, "T", "S")).toContain(
      'src="https://img.com/a%20%22b%22%20%3Cc%3E.jpg"',
    );
  });

  it.each([
    ["there is no photo", {}],
    ["the address is empty", { multimediaPrincipal: "" }],
    ["the address is not a web link", { multimediaPrincipal: "photo.jpg" }],
  ])("shows only the title and summary when %s", (_case, over) => {
    expect(
      buildDetailMarkdown(makeArticle(over), "Title", "Summary").split("\n\n"),
    ).toEqual([heading("Title"), "Summary\n"]);
  });
});
