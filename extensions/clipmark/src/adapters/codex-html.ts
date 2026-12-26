import MarkdownIt from "markdown-it";
import { registerMath, renderMath } from "./codex-math";
import { chatMedia } from "./codex-media";
import { tableOfContents, tocScript, tocStyles } from "./codex-toc";

export type ChatMessage = {
  speaker: "User" | "Assistant";
  text: string;
  images?: string[];
  annotations?: { quote: string; comment: string }[];
};

const markdown = new MarkdownIt({ html: false });
registerMath(markdown);
// The parser passes local picture URLs to chatMedia for validation. The renderer still removes file links.
const validateLink = markdown.validateLink.bind(markdown);
markdown.validateLink = (url) => /^file:\/\/\/[^/].*\.(?:png|jpe?g|gif|webp|avif)$/i.test(url) || validateLink(url);
const chartPrefix = "\uE200visualize\uE202";
// Markdown stops at the opening brace, so this rule can read the JSON before escapes or emphasis change it.
markdown.inline.ruler.before("escape", "visualization", (state, silent) => {
  if (!state.env.assistant || state.src[state.pos] !== "{" || !state.pending.endsWith(chartPrefix)) return false;
  const end = state.src.indexOf("\uE201", state.pos);
  if (end < 0 || end >= state.posMax) return false;
  if (!silent) {
    state.pending = state.pending.slice(0, -chartPrefix.length);
    state.push("visualization", "", 0).content = state.src.slice(state.pos, end);
  }
  state.pos = end + 1;
  return true;
});
const escape = markdown.utils.escapeHtml;
const policy =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'";
const theme = `
:root{color-scheme:light dark;--background:light-dark(#fff,#18191b);--foreground:light-dark(#202328,#eceef1);
--muted-foreground:light-dark(#626974,#abb2be);--border:light-dark(#dce0e5,#393c42);
--muted:light-dark(#f4f6f8,#22252a);--card:var(--background);--card-foreground:var(--foreground);
--blue:light-dark(#155bc7,#75aeff);--orange:light-dark(#c85b13,#ff9b56);--green:light-dark(#14794a,#74d28b);
--purple:light-dark(#7357c8,#b59bf6);--red:light-dark(#c33c4a,#ff8799);--yellow:light-dark(#976700,#f8cf66);
--viz-series-1:var(--blue);--viz-series-2:var(--orange);--viz-series-3:var(--green);
--viz-series-4:light-dark(#b43a79,#fa91bf);--viz-series-5:var(--purple);--viz-series-6:var(--yellow);
--primary:var(--blue);--primary-foreground:var(--background);--secondary:var(--muted);--secondary-foreground:var(--foreground)}
*{box-sizing:border-box}body{margin:0;color:var(--foreground);background:var(--background);font:16px/1.65 system-ui,sans-serif}
a{color:var(--blue);text-underline-offset:.2em}hr{border:0;border-top:1px solid var(--border);margin:1.3em 0}
img,svg,canvas{max-width:100%}table{border-collapse:collapse;display:block;overflow:auto}th,td{text-align:start;padding:.5em .8em;border:1px solid var(--border)}
`;

// These fragments normally inherit layout utilities and a small state API from the Codex host.
const frameStyles = `
body{padding:14px;display:flow-root;font-size:14px}.viz-row,.viz-controls,.nav{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.viz-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}.card{padding:1em;border:1px solid var(--border);border-radius:12px}
.text-small{font-size:.875em}.text-muted{color:var(--muted-foreground)}.tabular-nums{font-variant-numeric:tabular-nums}
button,select,input{font:inherit;accent-color:var(--blue)}button,select{background:var(--muted);color:inherit;border:1px solid var(--border);padding:.35em .9em;border-radius:20px;cursor:pointer}
button[aria-pressed=true],button[aria-selected=true],.btn-primary{background:var(--primary);color:var(--primary-foreground);border-color:transparent}
`;

function frame(fragment: string, title: string) {
  const page = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}; frame-src 'none'">
<style>${theme}${frameStyles}</style><body><script>
window.openai={widgetState:null,async setWidgetState(value){this.widgetState=value}};
new ResizeObserver(()=>parent.postMessage({height:document.body.offsetHeight},"*")).observe(document.body);
</script>${fragment}</body>`;
  return `<iframe title="${escape(title)}" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${escape(page)}"></iframe>`;
}

type Media = ReturnType<typeof chatMedia>;

function visual({ fragment, title }: { fragment: string; title: string }) {
  const warning = /(?:<script[^>]+src=|\bimport\b[^\n]*https?:\/\/)/i.test(fragment)
    ? '<span class="missing">This visualization uses external resources that may be unavailable offline.</span>'
    : "";
  return warning + frame(fragment, title);
}

export function visualizationPage(chart: { fragment: string; title: string }) {
  return page(chart.title, visual(chart));
}

async function picture(source: string, alt: string, media: Media, attachment = false) {
  const image = await media.image(source, attachment);
  if (!image) return '<span class="missing">This image is unavailable offline.</span>';
  return `<img alt="${escape(alt)}" src="data:image/${image.type};base64,${image.data.toString("base64")}">`;
}

async function renderText(text: string, media: Media, assistant = false) {
  const blocks = markdown.parse(text, { assistant });
  for (const block of blocks) {
    if (block.type !== "inline" || !block.children) continue;
    for (const part of block.children) {
      if (part.type === "math_inline") {
        part.content = await renderMath(part.content, markdown);
        part.type = "html_inline";
      } else if (part.type === "image") {
        part.content = await picture(String(part.attrGet("src") || ""), part.content, media);
        part.type = "html_inline";
      } else if (part.type === "visualization") {
        const chart = await media.visualization(part.content);
        part.content = chart
          ? visual(chart)
          : '<span class="missing">The original visualization is unavailable.</span>';
        part.type = "html_inline";
      } else if (part.type === "link_open") {
        const link = String(part.attrGet("href") || "");
        if (!/^(?:https?:\/\/|mailto:|#)/i.test(link)) part.attrs = null;
      }
    }
  }
  return markdown.renderer.render(blocks, markdown.options);
}

async function renderMessage(message: ChatMessage, media: Media, turn?: number) {
  const user = message.speaker === "User";
  let body = "";
  for (const { quote, comment } of message.annotations || []) {
    if (quote) {
      body += `<details><summary>Quoted passage</summary><blockquote>${await renderText(quote, media)}</blockquote></details>`;
    }
    if (comment) body += await renderText(comment, media);
  }
  body += await renderText(message.text, media, !user);
  for (const image of message.images || []) body += await picture(image, "Attached image", media, true);
  const anchor = turn ? ` id="turn-${turn}" tabindex="-1"` : "";
  return `<article class="${user ? "user" : "assistant"}"${anchor}><header>${user ? "You" : "Codex"}</header>${body}</article>`;
}

export async function renderChatHtml(id: string, title: string, messages: ChatMessage[], cwd?: string) {
  const media = chatMedia(id, cwd);
  const questions = messages.filter((message) => message.speaker === "User");
  const toc = questions.length > 1 ? tableOfContents(questions, markdown) : "";
  const articles = [];
  let turn = 0;
  for (const message of messages) {
    const number = toc && message.speaker === "User" ? ++turn : undefined;
    articles.push(await renderMessage(message, media, number));
  }
  return page(title, articles.join("\n"), toc);
}

function page(title: string, content: string, toc = "") {
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${policy}; frame-src 'self'">
<title>${escape(title)}</title>
<style>${theme}
main{max-width:900px;margin:auto;padding:clamp(16px,5vw,56px);overflow-wrap:anywhere}
h1,h2,h3,h4{line-height:1.3;text-wrap:pretty}h1{font-size:1.6em}main>h1{font-size:clamp(1.7em,5vw,2.4em);margin:0 0 1.1em;letter-spacing:-.03em}
article{margin:1.8rem 0}article>:last-child{margin-bottom:0}header{font-weight:650;font-size:.88rem;color:var(--muted-foreground);margin-bottom:.6em}
.user{border-radius:1rem;background:var(--muted);padding:1rem 1.35rem}.assistant header{color:var(--blue)}
details{margin:.75rem 0}summary{cursor:pointer;color:var(--blue);font-size:.9em}
blockquote{margin:1rem 0;padding-left:1rem;border-left:3px solid var(--border);color:var(--muted-foreground)}
.user>blockquote{margin:1.35em 0 .4em;font-size:.94em}.user>header+blockquote{margin-top:.7em}
.user>blockquote>:last-child{margin-bottom:0}.user>blockquote+p{margin-top:0}
.equation{display:block;overflow-x:auto;padding:.45em 0;margin:1em 0;font-size:1.15em}
.equation .katex{display:block;width:max-content;margin:auto}.math-source{white-space:pre-wrap}
code,pre{font: .92em/1.6 ui-monospace,monospace;background:var(--muted);border-radius:.3em}code{padding:.12em .25em}
pre{padding:1em;overflow:auto;border:1px solid var(--border)}pre code{font:inherit;padding:0}
img,iframe{display:block;margin:1.25rem auto;border-radius:.75rem}iframe{width:100%;height:440px;border:1px solid var(--border)}
.missing{color:var(--muted-foreground);font-style:italic} @media print{pre{white-space:pre-wrap}iframe,img{break-inside:avoid}}
${toc ? tocStyles : ""}</style></head>
<body>${toc}<main><h1>${escape(title)}</h1>
<script>
window.addEventListener("message",event=>{
  const height=event.data?.height;
  if(!Number.isFinite(height))return;
  for(const frame of document.querySelectorAll("iframe")){
    if(event.source===frame.contentWindow)frame.style.height=Math.max(100,Math.min(2000,Math.ceil(height)+2))+"px";
  }
});
</script>
${content}
</main>${toc ? tocScript : ""}</body></html>\n`;
}
