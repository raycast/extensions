import type { MarkdownIt } from "markdown-it";
import type { ChatMessage } from "./codex-html";

function turnLabel(message: ChatMessage, markdown: MarkdownIt) {
  const request = message.text.trim() || message.annotations?.find(({ comment }) => comment.trim())?.comment;
  if (!request) return message.images?.length ? "Image attachment" : "Quoted passage";

  const blocks = markdown.parse(request.slice(0, 2048), {});
  for (const { children } of blocks) {
    if (!children) continue;
    const label = children
      .map((part) => {
        if (part.type === "softbreak" || part.type === "hardbreak") return " ";
        if (["text", "code_inline", "math_inline"].includes(part.type)) return part.content;
        return "";
      })
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    if (label) {
      const characters = Array.from(label);
      return characters.length <= 88 ? label : characters.slice(0, 87).join("").trimEnd() + "…";
    }
  }
  return blocks.some(({ type }) => type === "fence" || type === "code_block") ? "Code snippet" : "Image attachment";
}

export function tableOfContents(questions: ChatMessage[], markdown: MarkdownIt) {
  const items = questions.map((question, index) => {
    const number = index + 1;
    const label = markdown.utils.escapeHtml(turnLabel(question, markdown));
    return `<li><a href="#turn-${number}"><span>${String(number).padStart(2, "0")}</span><span dir="auto">${label}</span></a></li>`;
  });
  return `<nav aria-label="Conversation turns"><details open>
<summary aria-label="Contents"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
<path d="M2 4h1m3 0h10M2 9h1m3 0h10M2 14h1m3 0h10"/></svg>
<span>Contents</span><span>${items.length} turns</span></summary>
<ol>${items.join("\n")}</ol></details></nav>`;
}

export const tocStyles = `
@media screen{
body{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:start;max-width:1220px;margin:auto}
main{width:100%;margin:0 auto}
.user{scroll-margin-top:24px}
nav{position:sticky;top:0;height:100dvh;padding:32px 12px 0;border-right:1px solid var(--border);z-index:1;background:var(--background)}
nav details{margin:0}nav details[open]{width:clamp(220px,22vw,285px)}nav details:not([open]) ol{display:none}
nav summary{display:flex;align-items:center;gap:10px;padding:0 12px;height:44px;color:var(--foreground);font-weight:620;list-style:none;border-radius:9px}
nav summary::-webkit-details-marker{display:none}
nav summary span:last-child{margin-left:auto;color:var(--muted-foreground);font-size:.82rem;font-weight:450}
nav ol{padding:0 0 20px;list-style:none;margin:10px 0 0;max-height:calc(100dvh - 86px);overflow:auto;overscroll-behavior:contain}
nav a{display:flex;align-items:baseline;gap:12px;padding:10px 12px;margin:2px 0;color:var(--foreground);font-size:.9rem;line-height:1.5;text-decoration:none;border-radius:9px}
nav a span:first-child{color:var(--muted-foreground);font-size:.78rem;font-variant-numeric:tabular-nums}
nav a span:last-child{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}
nav a:hover,nav summary:hover{background:var(--muted)}
nav a[aria-current]{background:color-mix(in srgb,var(--blue) 12%,transparent);font-weight:550}
nav a[aria-current],nav a[aria-current] span:first-child{color:var(--blue)}
nav a:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}
}
@media screen and (min-width:921px){nav details:not([open]) span{display:none}}
@media screen and (max-width:920px){
body{display:block}
nav{height:54px;padding:5px 8px;border:0;border-bottom:1px solid var(--border)}
nav details[open]{width:auto}nav summary::after{content:"";width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);margin:0 4px 3px}
nav details[open] summary::after{transform:rotate(225deg);margin:4px 4px 0 0}
nav ol{position:absolute;inset:100% 0 auto;margin:0;padding:4px 10px 10px;background:var(--background);border-bottom:1px solid var(--border);box-shadow:0 10px 16px #0001;max-height:60dvh}
.user{scroll-margin-top:70px}
}
@media print{nav{display:none}}
`;

// The links work without JavaScript. The script follows the reader as the document scrolls or resizes.
export const tocScript = `<script>
const menu=document.querySelector("nav details");
const list=menu.querySelector("ol");
const links=Array.from(list.querySelectorAll("a"));
const turns=links.map(link=>document.getElementById(link.hash.slice(1)));
const narrow=matchMedia("(max-width:920px)");
let current;
function reveal(){
  if(!menu.open||!current)return;
  const item=current.getBoundingClientRect(),box=list.getBoundingClientRect();
  if(item.top<box.top)list.scrollTop+=item.top-box.top;
  else if(item.bottom>box.bottom)list.scrollTop+=item.bottom-box.bottom;
}
function updateTurn(){
  const top=narrow.matches?72:26;
  let low=0,high=turns.length;
  while(low+1<high){
    const mid=Math.floor((low+high)/2);
    if(turns[mid].getBoundingClientRect().top<=top)low=mid;
    else high=mid;
  }
  if(Math.ceil(scrollY+innerHeight)>=document.documentElement.scrollHeight){
    const selected=links.findIndex(link=>link.hash===location.hash);
    if(selected>=0&&turns[selected].getBoundingClientRect().top>=top-4)low=selected;
    else if(scrollY>0)low=turns.length-1;
  }
  if(current===links[low])return;
  current?.removeAttribute("aria-current");
  current=links[low];
  current.setAttribute("aria-current","location");
  reveal();
}
function sizeMenu(){menu.open=!narrow.matches}
sizeMenu();
narrow.addEventListener("change",sizeMenu);
menu.addEventListener("toggle",reveal);
document.addEventListener("click",event=>{
  if(narrow.matches&&menu.open&&(!menu.contains(event.target)||event.target.closest("a")))menu.open=false;
});
document.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&narrow.matches&&menu.open){
    menu.open=false;
    menu.querySelector("summary").focus();
  }
});
window.addEventListener("scroll",updateTurn,{passive:true});
window.addEventListener("hashchange",updateTurn);
window.addEventListener("resize",updateTurn);
new ResizeObserver(updateTurn).observe(document.querySelector("main"));
updateTurn();
</script>`;
