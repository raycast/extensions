import { describe, expect, test } from "bun:test";

import { conversationMarkdown, messageBody } from "./conversation-markdown";

function at(index: number): Parameters<typeof conversationMarkdown>[1][number] {
  return {
    from: [{ name: "Jane", email: "jane@client.test" }],
    received_at: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
    text_body: [{ part_id: "1", type: "text/plain" }],
    html_body: [],
    body_values: { "1": { value: `Message ${index}`, is_encoding_problem: false } },
  };
}

describe("conversationMarkdown", () => {
  test("shows only the subject while the conversation loads", () => {
    expect(conversationMarkdown("Re: *hi*", [])).toBe("# Re: \\*hi\\*");
  });

  test("puts the newest message first", () => {
    const markdown = conversationMarkdown("Hello", [at(1), at(3), at(2)]);
    expect(markdown.indexOf("Message 3")).toBeLessThan(markdown.indexOf("Message 2"));
    expect(markdown.indexOf("Message 2")).toBeLessThan(markdown.indexOf("Message 1"));
    expect(markdown).not.toContain("earlier");
  });

  test("shows the 10 newest messages of a long conversation and counts the rest", () => {
    const markdown = conversationMarkdown(
      "Long",
      Array.from({ length: 48 }, (_, index) => at(index)),
    );
    expect(markdown).toContain("Message 47");
    expect(markdown).toContain("Message 38");
    expect(markdown).not.toContain("Message 37");
    expect(markdown).toContain("38 earlier messages");
  });
});

type BodyMessage = Parameters<typeof messageBody>[0];

function bodyMessage(parts: { readonly text?: string; readonly html?: string }): BodyMessage {
  return {
    text_body: parts.text === undefined ? [] : [{ part_id: "1", type: "text/plain" }],
    html_body: parts.html === undefined ? [] : [{ part_id: "2", type: "text/html" }],
    body_values: {
      ...(parts.text === undefined ? {} : { "1": { value: parts.text, is_encoding_problem: false } }),
      ...(parts.html === undefined ? {} : { "2": { value: parts.html, is_encoding_problem: false } }),
    },
  };
}

describe("messageBody", () => {
  test("shows Markdown from the HTML part of an HTML-only message, without images", () => {
    const body = messageBody(
      bodyMessage({
        html: '<p>Your order <b>shipped</b>.</p><img src="https://track.test/p.gif"><a href="https://shop.test/o/1"><img src="https://shop.test/logo.png">Track it</a><table><tr><td><img src="https://cdn.test/x.png">Total</td></tr></table>',
      }),
    );
    expect(body).toContain("Your order **shipped**.");
    expect(body).toContain("[Track it](https://shop.test/o/1)");
    expect(body).toContain("Total");
    expect(body).not.toContain("https://track.test");
    expect(body).not.toContain(".png");
  });

  test("flattens layout tables instead of drawing Markdown tables", () => {
    const body = messageBody(
      bodyMessage({
        html: '<table><tr><td><table><tr><td><h1>Sign in to Shipmail</h1></td></tr><tr><td><p>Enter this code.</p></td></tr><tr><td style="font-size:32px">404220</td></tr><tr><td><a href="https://shipmail.to/auth/link">Continue to Shipmail</a></td></tr></table></td></tr></table>',
      }),
    );
    expect(body).not.toContain("|");
    expect(body).toContain("Sign in to Shipmail");
    expect(body).toContain("404220");
    expect(body).toContain("[Continue to Shipmail](https://shipmail.to/auth/link)");
    expect(body).not.toMatch(/\n{3,}/);
  });

  test("shows the HTML part when the message also has a plain-text part", () => {
    expect(messageBody(bodyMessage({ text: "Hello Jane", html: "<p>Hello <b>Jane</b></p>" }))).toBe("Hello **Jane**");
  });

  test("keeps a link that only the HTML part carries", () => {
    const body = messageBody(
      bodyMessage({
        text: "Your receipt is online",
        html: '<p><a href="https://shop.test/receipt/1">Open receipt</a></p>',
      }),
    );
    expect(body).toBe("[Open receipt](https://shop.test/receipt/1)");
  });

  test("shows the plain-text part when the HTML part converts to nothing", () => {
    expect(
      messageBody(
        bodyMessage({ text: "Your receipt is ready.", html: '<p>&nbsp;</p><img src="https://track.test/p.gif">' }),
      ),
    ).toBe("Your receipt is ready.");
  });

  test("shows a plain-text body literally", () => {
    expect(messageBody(bodyMessage({ text: "![x](https://e.test/p.png) *hi*" }))).toBe(
      "!\\[x\\](https://e.test/p.png) \\*hi\\*",
    );
  });

  test("loads nothing from text that looks like an image or HTML inside the HTML part", () => {
    const body = messageBody(
      bodyMessage({
        html: '<p>&lt;img src="https://evil.test/a.png"&gt;</p><pre>![c](https://evil.test/c.png)</pre>',
      }),
    );
    expect(body).not.toContain("<img");
    expect(body).not.toMatch(/(^|[^\\])!\[/);
  });
});
