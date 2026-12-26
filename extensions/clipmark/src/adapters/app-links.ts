import { Link, LinkingError } from "../link";
import { readWindow } from "./accessibility";
import { chatTitle, codexRoute } from "./codex";
import { chatShortcut, deepLinkLabels } from "./active-codex";
import { lookupTickTickItem, tickTickItem, tickTickTarget, tickTickWindow } from "./ticktick";

export { currentCodexChat } from "./active-codex";

export const chatApps = new Set(["com.openai.codex", "com.openai.chat"]);
export const tickTickApps = new Set(["com.TickTick.task.mac", "com.TickTick.task.mac.mas"]);

type Page = { title: string; url: string; productTitle?: string };

// The product heading is inside the first shelf. Later shelves can name unrelated recommendations.
const storeHeading = `
    if (role === "AXList" && text(node, "AXIdentifier") === "AppStore.productPage") {
      const shelf = children(node)[0];
      const header = children(shelf).find(el => text(el, "AXIdentifier") === "AppStore.shelfItem.ProductLockupCollectionViewCell");
      const title = children(header).find(el => text(el, "AXIdentifier") === "AppStore.shelfItemSubComponent.title");
      if (title) pages[0].productTitle = text(title, "AXValue") || text(title, "AXTitle");
    }`;

// Only inspect the window and its documents, never arbitrary links in the sidebar or page content.
function pageScript(includeProduct = false) {
  return `
  const pages = [{ title: text(window, "AXTitle"), url: text(window, "AXDocument") || text(window, "AXURL") }];
  const queue = [window];
  for (let count = 0; queue.length && count < 90; count++) {
    const node = queue.shift();
    const role = text(node, "AXRole");
    ${includeProduct ? storeHeading : ""}
    if (role === "AXWebArea") {
      pages.push({ title: text(node, "AXTitle"), url: text(node, "AXURL") });
    } else if (role !== "AXTextArea" && role !== "AXTextField") {
      queue.push(...children(node).slice(0, 90 - queue.length));
    }
  }
  return pages;
`;
}

function standardUrl(input: string) {
  if (!URL.canParse(input)) return;
  const url = new URL(input);
  if (!url.username && !url.password && !url.port) return url;
}

function chatUrl(input: string) {
  const url = standardUrl(input);
  if (!url) return;
  if (url.protocol === "https:" && ["chatgpt.com", "chat.openai.com"].includes(url.hostname)) {
    if (/^\/(?:g\/[\w-]+\/)?c\/[\w-]+\/?$/.test(url.pathname)) return "https://chatgpt.com" + url.pathname;
    return;
  }
  const route = codexRoute(url);
  if (route) return `codex://threads/${route.id}` + (route.host ? "?hostId=" + encodeURIComponent(route.host) : "");
}

function storeUrl(input: string) {
  const url = standardUrl(input);
  if (!url || !["https:", "macappstore:", "itms-apps:", "itms-appss:"].includes(url.protocol)) return;
  if (url.hostname !== "apps.apple.com" && url.hostname !== "itunes.apple.com") return;
  const match = url.pathname.match(/^\/(?:[a-z]{2}\/)?(?:mac\/)?app\/(?:[^/]+\/)?id([1-9]\d*)\/?$/i);
  if (match) return "https://apps.apple.com/app/id" + match[1];
}

// Use only the invoking application's dedicated link command. Generic Copy can
// point at a message body or an unrelated text field.
async function menuLink(bundle: string, labels: string[]) {
  return readWindow<Page>(
    bundle,
    `const labels = ${JSON.stringify(labels)};
     const bar = attribute(app, "AXMenuBar");
     for (const top of children(bar).slice(1)) {
       const menu = children(top)[0];
       for (const entry of children(menu)) {
         if (!labels.includes(text(entry, "AXTitle").toLowerCase())) continue;
         const enabled = attribute(entry, "AXEnabled");
         if (!enabled || !ObjC.unwrap(enabled)) continue;
         return withTemporaryClipboard(() => press(entry), copiedLink);
       }
     }
     return null;`,
  );
}

function item(app: string, title: string, url: string): Link[] {
  return [{ kind: "item", app, title: title.trim() || app, url }];
}

export async function chatLinks(bundle: string, app: string): Promise<Link[]> {
  const pages = (await readWindow<Page[]>(bundle, pageScript())) || [];
  const title = chatTitle(pages[0]?.title || "");
  // Some Codex builds report ChatGPT as the application name even for local threads.
  function conversation(url: string, label = title) {
    return item(url.startsWith("codex:") ? "Codex" : app, label, url);
  }
  // The window's own document identifies the active chat more reliably than an embedded web area.
  const current = chatUrl(pages[0]?.url || "");
  if (current) return conversation(current);
  const local = pages.filter((page) => page.url.startsWith("app:") || page.url.startsWith("codex:"));
  const documents = local.length ? local : pages;
  const links = new Map(documents.map((page) => [chatUrl(page.url), page]));
  links.delete(undefined);
  if (links.size === 1) {
    for (const [url, page] of links) {
      if (url) return conversation(url, chatTitle(page.title) || title);
    }
  }
  const copied = await menuLink(bundle, [...deepLinkLabels, "copy deeplink", "copy deep link", "复制深度链接"]);
  const link = copied || (bundle === "com.openai.codex" ? await readWindow<Page>(bundle, chatShortcut, false) : null);
  const url = chatUrl(link?.url || "");
  if (url) return conversation(url, chatTitle(link?.title || "") || title);
  throw new LinkingError(
    "In Copy Link as…, use ⌘K to choose a Codex chat, or open the ChatGPT conversation in a browser.",
  );
}

export async function tickTickLinks(
  bundle: string,
  service: Preferences["tickTickLinkFormat"] = "auto",
): Promise<Link[]> {
  const current = await tickTickWindow(bundle);
  const direct = tickTickTarget(standardUrl(current?.url || ""));
  if (direct && (!current?.id || current.id === direct.id)) {
    return tickTickItem(current?.taskTitle || current?.title || "", direct, service);
  }
  const copied = await menuLink(bundle, [
    "copy task link",
    "copy note link",
    "复制任务链接",
    "复制笔记链接",
    "複製任務鏈接",
    "複製筆記鏈接",
    "aufgabenlink kopieren",
    "link der aufgabe kopieren",
    "notizlink kopieren",
    "notizlink kopieren.",
  ]);
  const target = tickTickTarget(standardUrl(copied?.url || ""));
  if (target && (!current?.id || current.id === target.id)) {
    return tickTickItem(current?.taskTitle || copied?.title || current?.title || "", target, service);
  }
  return lookupTickTickItem(bundle, current, service);
}

// Only open the share picker on a product page. Copy is the only permitted
// destination, and only inside that picker.
const storeProduct = `
  const queue = [window];
  let product = false;
  let share = null;
  for (let i = 0; queue.length && i < 260; i++) {
    const node = queue.shift();
    const role = text(node, "AXRole");
    if (/product[ _]?page/i.test(text(node, "AXIdentifier"))) product = true;
    if (["AXButton", "AXMenuButton", "AXPopUpButton"].includes(role) &&
        ["AXDescription", "AXTitle", "AXHelp"].some(key => /^(Share|Teilen|分享|共享|Share App|App teilen|分享 App|共享 App)(…|[.]{3})?$/i.test(text(node,key)))) {
      if (share) return null;
      share = node;
    }
    if (!["AXStaticText", "AXTextField", "AXTextArea"].includes(role)) queue.push(...children(node).slice(0, 260-queue.length));
  }
  if (!product || !share) return null;
  const title = text(window, "AXTitle");
  const focus = attribute(app, "AXFocusedUIElement");
  if (focus && ["AXMenu", "AXMenuItem", "AXPopover", "AXSheet"].includes(text(focus, "AXRole"))) return null;
  if (!press(share, 0.4)) return null;
  let picker;
  for (let attempt = 0; attempt < 8; attempt++) {
    delay(0.1);
    const roots = [attribute(app, "AXFocusedUIElement"), attribute(share, "AXShownMenuUIElement"),
      ...children(share), ...children(window), ...children(app)];
    for (const node of roots) {
      if (!node) continue;
      const role = text(node, "AXRole");
      if (role === "AXMenu" || role === "AXPopover" || role === "AXSheet") { picker = node; break; }
      if (role === "AXMenuItem") { picker = attribute(node, "AXParent"); break; }
    }
    if (picker) break;
  }
  if (!picker) return null;
  try {
    const entries = children(picker);
    for (let i = 0; entries.length && i < 120; i++) {
      const entry = entries.shift();
      const name = text(entry, "AXTitle") || text(entry, "AXDescription");
      if (/^(Copy Link|Copy|Link kopieren|Kopieren|复制链接|复制|拷贝链接|拷贝|拷貝連結|複製連結)$/i.test(name) &&
          ["AXButton", "AXMenuItem", "AXRow"].includes(text(entry, "AXRole"))) {
        const copied = withTemporaryClipboard(() => press(entry), copiedLink);
        return copied && { title: copied.title || title, url: copied.url };
      }
      entries.push(...children(entry).slice(0,120-entries.length));
    }
    return null;
  } finally {
    $.AXUIElementPerformAction(picker, $("AXCancel"));
  }
`;

export async function appStoreLinks(): Promise<Link[]> {
  const bundle = "com.apple.AppStore";
  const pages = (await readWindow<Page[]>(bundle, pageScript(true))) || [];
  const front = pages[0];
  function product(url: string, source?: Page | null) {
    const sameProduct = pages.filter((page) => storeUrl(page.url) === url);
    const title = [front?.productTitle, source?.title, ...sameProduct.map((page) => page.title), front?.title]
      .map((value) =>
        value
          ?.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
          .replace(/\s+/g, " ")
          .trim(),
      )
      .find((value) => value && !/^(?:Mac )?App Store$/i.test(value));
    return item("App Store", title || "App Store · " + url.split("/id").at(-1), url);
  }
  const direct = storeUrl(front?.url || "");
  if (direct) return product(direct, front);

  // A search or category page can include other apps' product pages.
  if (!front?.url) {
    const products = new Map<string, Page>();
    for (const page of pages.slice(1)) {
      const url = storeUrl(page.url);
      if (url) products.set(url, page);
    }
    if (products.size === 1) {
      const [url, page] = [...products][0];
      return product(url, page);
    }
  }
  const copied = await menuLink(bundle, ["copy link", "复制链接", "拷贝链接", "拷貝連結", "link kopieren"]);
  const menuUrl = storeUrl(copied?.url || "");
  if (menuUrl) return product(menuUrl, copied);
  const shared = await readWindow<Page>(bundle, storeProduct);
  const shareUrl = storeUrl(shared?.url || "");
  if (shareUrl) return product(shareUrl, shared);
  throw new LinkingError("Open an App Store product page or use Share > Copy Link.");
}
