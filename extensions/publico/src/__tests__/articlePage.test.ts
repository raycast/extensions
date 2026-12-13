import { describe, it, expect } from "vitest";
import { buildReaderMarkdown, parseArticlePage } from "../utils/articlePage";
import { TRANSPARENT_PIXEL } from "../utils/sidePhoto";

// Invented text in the layout of a publico.pt article page (2026-12-12).
// "piano" and "paywall-disclaimer" are Público's own names.
const GATE =
  '<div class="pw-container"><div class="pw-wrapper"><div class="pw-section" id="piano--content-gate">Oferta</div></div></div>';

function page(
  body: string,
  { free = true as boolean | string | null, before = "" } = {},
): string {
  const ld =
    free === null
      ? { "@type": "NewsArticle" }
      : { "@type": "NewsArticle", isAccessibleForFree: free };
  return `<!DOCTYPE html><html><head>
    <script type="application/ld+json">${JSON.stringify(ld)}</script></head>
    <body><p>Menu</p><article id="story">
    <header id="story-header"><h1>Título</h1><p>Lead</p></header>${before}
    <div class="story__body" data-ad-slots="1" id="story-body">${body}</div>
    <footer id="story-footer"><p>Rodapé</p></footer></article>
    <aside><p>Comentários</p></aside></body></html>`;
}
const text = (body: string) => parseArticlePage(page(body)).markdown;

describe("parseArticlePage text", () => {
  it("keeps the article's paragraphs and nothing around them", () => {
    expect(text(`<p>Um.</p>${GATE}<p>Dois.</p>`)).toBe("Um.\n\nDois.");
  });

  it("keeps links, emphasis and subheadings", () => {
    expect(
      text(
        '<h2>Parte</h2><p>Ver <a href="https://www.publico.pt/a">isto</a>, <em>já</em> e <strong>bem</strong>.</p>',
      ),
    ).toBe(
      "### Parte\n\nVer [isto](https://www.publico.pt/a), *já* e **bem**.",
    );
  });

  it("resolves relative links and drops ones that are not web addresses", () => {
    expect(
      text(
        '<p><a href="/b">um</a> <a href="javascript:x()">dois</a> <a>três</a></p>',
      ),
    ).toBe("[um](https://www.publico.pt/b) dois três");
  });

  it("keeps spaces outside the links", () => {
    // "Veja[esta](…)agora" would join the words.
    expect(text('<p>Veja<a href="/a"> esta notícia </a>agora.</p>')).toBe(
      "Veja [esta notícia](https://www.publico.pt/a) agora.",
    );
  });

  it("keeps the words of inline tags it does not know", () => {
    expect(
      text('<p>A <span class="concept-word">espécie</span> vive.</p>'),
    ).toBe("A espécie vive.");
  });

  it("keeps spaces outside the emphasis marks", () => {
    // "**bem **agora" would show the asterisks.
    expect(text("<p>muito <strong>bem </strong>agora</p>")).toBe(
      "muito **bem** agora",
    );
  });

  it("decodes entities once and escapes what markdown would eat", () => {
    expect(text("<p>Caf&eacute; &amp; 5 * 3 _a_ [b] &lt;i&gt;</p>")).toBe(
      "Café \\& 5 \\* 3 \\_a\\_ \\[b\\] \\<i\\>",
    );
  });

  it("does not turn a paragraph into a list or a heading", () => {
    expect(text("<p>1. Primeiro</p><p>- traço</p><p># nota</p>")).toBe(
      "1\\. Primeiro\n\n\\- traço\n\n\\# nota",
    );
  });

  it("keeps lists and block quotes", () => {
    expect(
      text(
        "<ul><li>um</li><li>dois</li></ul><ol><li>a</li><li>b</li></ol><blockquote><p>Disse.</p></blockquote>",
      ),
    ).toBe("- um\n- dois\n\n1. a\n2. b\n\n> Disse.");
  });

  it("drops pull quotes, which repeat a sentence of the article", () => {
    expect(
      text(
        '<p>Um.</p><aside class="story__callout story__callout--quote" aria-hidden="true"><blockquote><div>Um.</div></blockquote></aside><p>Dois.</p>',
      ),
    ).toBe("Um.\n\nDois.");
  });

  it("shows photos with their captions", () => {
    expect(
      text(
        '<figure><img src="https://imagens.publico.pt/a b.jpg" alt="x"><figcaption>Legenda</figcaption></figure>',
      ),
    ).toBe(
      "![](https://imagens.publico.pt/a%20b.jpg?raycast-height=240)\n\n*Legenda*",
    );
  });

  it("keeps a photo address's own settings", () => {
    expect(
      text('<img src="https://imagens.publico.pt/a?tp=UH&amp;w=800">'),
    ).toBe("![](https://imagens.publico.pt/a?tp=UH&w=800&raycast-height=240)");
  });

  it("reads text inside wrappers it does not know", () => {
    expect(text("<div><section><p>Dentro.</p></section></div>")).toBe(
      "Dentro.",
    );
  });

  it("keeps text that sits outside any paragraph", () => {
    expect(text("Solto.<p>Um.</p>")).toBe("Solto.\n\nUm.");
  });
});

describe("parseArticlePage omissions", () => {
  it("notices what it could not show", () => {
    for (const embed of [
      '<iframe src="https://x"></iframe>',
      "<video></video>",
      '<aside class="story__box"><p>Caixa</p></aside>',
      "<table><tr><td>1</td></tr></table>",
    ]) {
      expect(parseArticlePage(page(`<p>Um.</p>${embed}`))).toMatchObject({
        markdown: "Um.",
        hasOmissions: true,
      });
    }
  });

  it("does not count the gate, scripts or pull quotes", () => {
    const body = `<p>Um.</p>${GATE}<script>x</script><div class="pubHolder"></div><aside class="story__callout story__callout--quote"><p>Um.</p></aside>`;
    expect(parseArticlePage(page(body)).hasOmissions).toBe(false);
  });
});

describe("parseArticlePage access", () => {
  const access = (html: string) => parseArticlePage(html).access;

  it("follows the page's own marker", () => {
    expect(access(page("<p>Um.</p>", { free: true }))).toBe("free");
    expect(access(page("<p>Um.</p>", { free: false }))).toBe("subscribers");
    expect(access(page("<p>Um.</p>", { free: "False" }))).toBe("subscribers");
  });

  it("is never free when the page shows the subscriber notice", () => {
    const body =
      '<p>Um.</p><div class="pw-container"><div id="paywall-disclaimer">Assine</div></div>';
    expect(access(page(body, { free: true }))).toBe("subscribers");
    expect(parseArticlePage(page(body, { free: false })).markdown).toBe("Um.");
  });

  it("does not guess when the page says nothing", () => {
    expect(access(page("<p>Um.</p>", { free: null }))).toBe("unknown");
    expect(access("<html><body></body></html>")).toBe("unknown");
  });

  it("survives a broken marker", () => {
    expect(
      access(
        '<script type="application/ld+json">{oops</script><div id="story-body"><p>Um.</p></div>',
      ),
    ).toBe("unknown");
  });
});

describe("parseArticlePage without an article", () => {
  it("returns no text", () => {
    expect(parseArticlePage("").markdown).toBe("");
    expect(parseArticlePage("<p>Challenge</p>").markdown).toBe("");
  });
});

describe("buildReaderMarkdown", () => {
  const base = {
    title: "Um *título*",
    byline: "Ana Lopes · 12/12/2026, 14:30",
    photoUrl: "https://imagens.publico.pt/a.jpg",
    summary: "Resumo.",
    url: "https://www.publico.pt/a",
  };
  const free = { access: "free", markdown: "Texto.", hasOmissions: false };

  it("shows title, byline, photo, text and a link, in that order", () => {
    expect(buildReaderMarkdown({ ...base, page: free as never })).toBe(
      [
        "# Um \\*título\\*",
        "Ana Lopes · 12/12/2026, 14:30",
        `<img src="https://imagens.publico.pt/a.jpg" width="270" height="180" align="right" />\n<img src="${TRANSPARENT_PIXEL}" width="16" height="180" align="right" />`,
        "Texto.",
        "---",
        "[Read on publico.pt](https://www.publico.pt/a)",
      ].join("\n\n"),
    );
  });

  it("says the rest is for subscribers, and where to go on", () => {
    const md = buildReaderMarkdown({
      ...base,
      page: { ...free, access: "subscribers" } as never,
    });
    expect(md).toContain("Texto.");
    expect(md).toContain(
      "The rest of this article is for Público subscribers.",
    );
    expect(md).toContain("[Continue on publico.pt](https://www.publico.pt/a)");
  });

  it("never presents an article it is unsure of as whole", () => {
    expect(
      buildReaderMarkdown({
        ...base,
        page: { ...free, access: "unknown" } as never,
      }),
    ).toContain("There may be more of this article on publico.pt.");
  });

  it("says when something was left out", () => {
    expect(
      buildReaderMarkdown({
        ...base,
        page: { ...free, hasOmissions: true } as never,
      }),
    ).toContain(
      "Some parts, such as videos or tables, are only on publico.pt.",
    );
  });

  it("falls back to the summary when there is no text", () => {
    const md = buildReaderMarkdown({
      ...base,
      page: { ...free, markdown: "" } as never,
    });
    expect(md).toContain("Resumo.");
    expect(md).toContain("Raycast can't show the text of this article.");
  });

  it("puts the summary above an opening that is only links", () => {
    const links = text('<ul><li><a href="/b">Outra [notícia]</a></li></ul>');
    const md = buildReaderMarkdown({
      ...base,
      page: { access: "subscribers", markdown: links, hasOmissions: false },
    });
    expect(md).toContain(`Resumo.\n\n${links}\n\n---`);
    expect(md).not.toContain("Raycast can't show the text");
  });

  it("leaves the summary out when there are words beside the links", () => {
    const md = buildReaderMarkdown({
      ...base,
      page: { ...free, markdown: text('<p>Ver <a href="/b">isto</a></p>') },
    } as never);
    expect(md).not.toContain("Resumo.");
  });

  describe("for a photo gallery", () => {
    const gallery = {
      ...base,
      url: "https://www.publico.pt/2026/12/13/fotogaleria/a-1",
    };
    const photos = `[See all the photos on publico.pt](${gallery.url})`;

    it("links to the rest of the photos after the text", () => {
      const md = buildReaderMarkdown({ ...gallery, page: free as never });
      expect(md.endsWith(`Texto.\n\n---\n\n${photos}`)).toBe(true);
    });

    it("shows the summary and the link when there is no text", () => {
      const md = buildReaderMarkdown({
        ...gallery,
        page: { ...free, markdown: "" } as never,
      });
      expect(md.endsWith(`Resumo.\n\n---\n\n${photos}`)).toBe(true);
    });

    it("links to the photos when the page doesn't say who can read it", () => {
      const md = buildReaderMarkdown({
        ...gallery,
        page: { ...free, access: "unknown" } as never,
      });
      expect(md.endsWith(photos)).toBe(true);
    });

    it("doesn't promise the photos of a subscriber gallery", () => {
      const md = buildReaderMarkdown({
        ...gallery,
        page: { ...free, access: "subscribers" } as never,
      });
      expect(md).toContain("[Continue on publico.pt]");
      expect(md).not.toContain("See all the photos");
    });

    it("doesn't take a word in the address for a gallery", () => {
      const md = buildReaderMarkdown({
        ...base,
        url: "https://www.publico.pt/2026/12/13/noticia/fotogaleria-2",
        page: free as never,
      });
      expect(md).not.toContain("See all the photos");
    });
  });

  it("falls back to the summary and the reason after a failure", () => {
    const md = buildReaderMarkdown({ ...base, errorMessage: "No connection." });
    expect(md).toContain("Resumo.");
    expect(md).toContain("Couldn't load the article. No connection.");
  });

  it("shows the summary, and no verdict, while loading", () => {
    const md = buildReaderMarkdown(base);
    expect(md.endsWith("Resumo.")).toBe(true);
  });

  it("leaves out a photo without a usable address", () => {
    expect(
      buildReaderMarkdown({ ...base, photoUrl: "javascript:alert(1)" }),
    ).not.toContain("<img");
  });

  it("leaves out a missing photo or byline", () => {
    expect(buildReaderMarkdown({ ...base, photoUrl: null, byline: "" })).toBe(
      "# Um \\*título\\*\n\nResumo.",
    );
  });
});
