import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";
import { truncateText } from "./markdown";
import type {
  ImageCandidate,
  PostAttachment,
  QmsAutocompleteUser,
  QmsBlacklistUser,
  QmsContact,
  QmsDialog,
  QmsMessage,
  QmsThreadResult,
  QmsXhrEnvelope,
} from "./types";
import { absolutizeUrl, FORUM_BASE } from "./urls";

export interface ParseQmsMessagesOptions {
  thread_id?: number;
  member_id?: number;
  username?: string;
  include_quotes?: boolean;
  max_message_length?: number;
  max_text_length?: number;
}

interface ThumbMeta {
  width?: number;
  height?: number;
  size_label?: string;
}

interface QmsRenderContext {
  includeQuotes: boolean;
  listDepth: number;
  images: Map<string, ImageCandidate>;
  attachments: Map<string, PostAttachment>;
  thumbMeta: Map<number, ThumbMeta>;
}

const IMAGE_EXT_RE = /\.(?:jpe?g|png|webp|gif|bmp|avif)(?:[?#].*)?$/i;
const TRACKER_OR_UI_IMG_RE =
  /(?:\/(?:style_emoticons|emoticons|smiles|style_images)\/|(?:spacer|blank|pixel)\.gif|mc\.yandex\.ru|counter\.yadro\.ru)/i;

function cleanWs(input: string): string {
  return input
    .replace(/[\u200b\u00a0]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeMarkdown(md: string): string {
  let inCode = false;
  return md
    .replace(/\u200b/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => {
      if (line.trimStart().startsWith("```")) {
        inCode = !inCode;
        return line.trim();
      }
      return inCode ? line.trimEnd() : line.replace(/^\t+/, "").trimEnd();
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function parseNonNegInt(raw?: string | null): number | undefined {
  if (!raw) return undefined;
  const s = raw.trim();
  if (!/^\d+$/.test(s)) return undefined;
  const n = Number(s);
  return Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}

function parsePositiveInt(raw?: string | null): number | undefined {
  const n = parseNonNegInt(raw);
  return n !== undefined && n > 0 ? n : undefined;
}

function extractQueryInt(href: string | undefined, param: string): number | undefined {
  if (!href) return undefined;
  const re = new RegExp(`[?&]${param}=(\\d+)`, "i");
  const m = href.match(re);
  return m ? Number(m[1]) : undefined;
}

function extractAttachId(url: string, explicitAttr?: string): number | undefined {
  const direct = parsePositiveInt(explicitAttr);
  if (direct !== undefined) return direct;
  const mDl = url.match(/\/dl\/post\/(\d+)\//i);
  if (mDl) return Number(mDl[1]);
  const mAct = url.match(/[?&]act=attach\b[^#]*?[?&]id=(\d+)/i) || url.match(/[?&]id=(\d+)[^#]*?[?&]act=attach\b/i);
  if (mAct) return Number(mAct[1]);
  return undefined;
}

function extractCssBgUrl(style?: string): string | undefined {
  if (!style) return undefined;
  const m = style.match(/url\(\s*(['"]?)([^'")]+)\1\s*\)/i);
  if (!m) return undefined;
  const raw = m[2].trim();
  if (!raw || raw.startsWith("data:")) return undefined;
  return absolutizeUrl(raw, FORUM_BASE);
}

function extractAvatarUrl($: cheerio.CheerioAPI, $el: cheerio.Cheerio<AnyNode>): string | undefined {
  const img = $el
    .find("img.avatar, .avatar img, .avatar-wrap img, img")
    .filter((_, node) => {
      const src = ($(node).attr("data-src") || $(node).attr("src") || "").trim();
      return Boolean(src && !src.startsWith("data:") && !TRACKER_OR_UI_IMG_RE.test(src));
    })
    .first();
  if (img.length) {
    const raw = (img.attr("data-src") || img.attr("src") || "").trim();
    if (raw && !raw.startsWith("data:")) {
      return absolutizeUrl(raw, FORUM_BASE);
    }
  }

  const styled = $el.is('[style*="url("]') ? $el : $el.find('[style*="url("]').first();
  if (styled.length) {
    return extractCssBgUrl(styled.attr("style"));
  }
  return undefined;
}

function decodeHtmlEntitiesIfNeeded(raw: string): string {
  if (!raw.includes("&")) return raw.trim();
  const $ = cheerio.load(`<span>${raw}</span>`);
  return $("span").text().trim();
}

function isSmileyOrUiImage($el: cheerio.Cheerio<AnyNode>, src: string): boolean {
  const cls = ($el.attr("class") || "").toLowerCase();
  if (/\b(?:smilie|smiley|emo|emoji|icon|read-status)\b/.test(cls)) return true;
  if (TRACKER_OR_UI_IMG_RE.test(src)) return true;
  const w = parsePositiveInt($el.attr("width"));
  const h = parsePositiveInt($el.attr("height"));
  if ((w !== undefined && w <= 24) || (h !== undefined && h <= 24)) return true;
  return false;
}

function collectThumbMeta(html: string): Map<number, ThumbMeta> {
  const map = new Map<number, ThumbMeta>();
  const re = /fix_linked_img_thumb\(\s*["'](\d+)(?:-[^"']*)?["']\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*["']([^"']*)["']\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const id = Number(m[1]);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    const width = Number(m[2]) || undefined;
    const height = Number(m[3]) || undefined;
    const sizeLabel = cleanWs(m[4]) || undefined;
    map.set(id, {
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
      ...(sizeLabel ? { size_label: sizeLabel } : {}),
    });
  }
  return map;
}

function addImageCandidate(ctx: QmsRenderContext, candidate: ImageCandidate): void {
  if (!candidate.url || candidate.url.startsWith("data:")) return;
  const existing = ctx.images.get(candidate.url);
  if (!existing) {
    ctx.images.set(candidate.url, candidate);
    return;
  }
  if (!existing.thumbnail_url && candidate.thumbnail_url) existing.thumbnail_url = candidate.thumbnail_url;
  if (!existing.attach_id && candidate.attach_id) existing.attach_id = candidate.attach_id;
  if (!existing.alt && candidate.alt) existing.alt = candidate.alt;
  if (!existing.width && candidate.width) existing.width = candidate.width;
  if (!existing.height && candidate.height) existing.height = candidate.height;
  if (!existing.size_label && candidate.size_label) existing.size_label = candidate.size_label;
}

function addAttachment(ctx: QmsRenderContext, att: PostAttachment): void {
  if (!att.url) return;
  if (!ctx.attachments.has(att.url)) {
    ctx.attachments.set(att.url, att);
  }
}

function extractCodeText($: cheerio.CheerioAPI, node: AnyNode): string {
  if (node.type === "text") {
    return ((node as { data?: string }).data ?? "").replace(/\r\n?/g, "\n");
  }
  if (node.type !== "tag") return "";
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === "br") return "\n";
  if (tag === "script" || tag === "style") return "";
  let inner = "";
  for (const child of el.children || []) {
    inner += extractCodeText($, child);
  }
  if (tag === "p" || tag === "div" || tag === "li") {
    return `${inner}\n`;
  }
  return inner;
}

function renderTable($: cheerio.CheerioAPI, tableEl: Element, ctx: QmsRenderContext): string {
  const rows: string[][] = [];
  $(tableEl)
    .find("tr")
    .each((_, tr) => {
      const cells: string[] = [];
      $(tr)
        .children("th, td")
        .each((__, cell) => {
          const text = cleanWs(renderChildren($, cell, ctx)).replace(/\|/g, "\\|");
          cells.push(text);
        });
      if (cells.length > 0) rows.push(cells);
    });
  if (rows.length === 0) return "";
  const cols = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: cols }, (_, i) => r[i] ?? "");
  const header = pad(rows[0]);
  const sep = Array.from({ length: cols }, () => "---");
  const lines = [
    `| ${header.join(" | ")} |`,
    `| ${sep.join(" | ")} |`,
    ...rows.slice(1).map((r) => `| ${pad(r).join(" | ")} |`),
  ];
  return `\n\n${lines.join("\n")}\n\n`;
}

function renderChildren($: cheerio.CheerioAPI, el: Element, ctx: QmsRenderContext): string {
  let out = "";
  for (const child of el.children || []) {
    let chunk = renderNode($, child, ctx);
    if (!chunk) continue;
    if (child.type === "text" && (out === "" || out.endsWith("\n"))) {
      chunk = chunk.replace(/^ +/, "");
    }
    out += chunk;
  }
  return out;
}

function renderNode($: cheerio.CheerioAPI, node: AnyNode, ctx: QmsRenderContext): string {
  if (node.type === "text") {
    // Collapse raw HTML source line-wraps and NBSPs like a browser (explicit <br> emits "\n")
    return ((node as { data?: string }).data ?? "").replace(/[\u200b\u00a0]/g, " ").replace(/[ \t\r\n]+/g, " ");
  }
  if (node.type !== "tag") return "";

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === "script" || tag === "style" || tag === "noscript") return "";
  if (tag === "wbr") return "";

  const $el = $(el);
  const cls = ($el.attr("class") || "").split(/\s+/).filter(Boolean);
  const classes = new Set(cls);

  // 4PDA IPB post-block containers (quotes, spoilers, code, hide, staff notices)
  if (classes.has("post-block")) {
    const titleEl = $el.children(".block-title").first();
    const bodyEl = $el.children(".block-body").first()[0] as Element | undefined;
    const titleText = cleanWs(titleEl.text());

    if (classes.has("quote")) {
      const snapHref = titleEl.find('a[href*="findpost"], a[href*="p="]').first().attr("href") || "";
      const snapPid = extractQueryInt(snapHref, "pid") ?? extractQueryInt(snapHref, "p");
      const label = titleText || "Quote";
      if (!ctx.includeQuotes) {
        return `\n[Quote: ${label}${snapPid ? ` #${snapPid}` : ""}]\n`;
      }
      const inner = bodyEl ? normalizeMarkdown(renderChildren($, bodyEl, ctx)) : cleanWs($el.text());
      const quoted = inner
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
      return `\n\n> 💬 **${label}**${snapPid ? ` (#${snapPid})` : ""}:\n${quoted}\n\n`;
    }

    if (classes.has("spoil")) {
      const spTitle = titleText || "Spoiler";
      const inner = bodyEl ? normalizeMarkdown(renderChildren($, bodyEl, ctx)) : "";
      const quoted = inner
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
      return `\n\n> 📂 **[Spoiler: ${spTitle}]**\n${quoted}\n\n`;
    }

    if (classes.has("code")) {
      const rawCode = bodyEl ? extractCodeText($, bodyEl) : extractCodeText($, el);
      const codeBody = rawCode.replace(/^\n+|\n+$/g, "");
      const lang = titleText && !/^код$/i.test(titleText) ? titleText.replace(/\s+/g, "-") : "";
      return `\n\n\`\`\`${lang}\n${codeBody}\n\`\`\`\n\n`;
    }

    if (classes.has("hide") || classes.has("cur") || classes.has("mod") || classes.has("ex")) {
      const badge = classes.has("cur")
        ? "Curator"
        : classes.has("mod")
          ? "Moderator"
          : classes.has("ex")
            ? "Admin"
            : "Hidden";
      const isDefaultRoleTitle =
        titleText.toLowerCase() === badge.toLowerCase() || /^(?:скрыто|куратор|модератор|админ)$/i.test(titleText);
      const header = titleText && !isDefaultRoleTitle ? `[${badge}: ${titleText}]` : `[${badge}]`;
      const inner = bodyEl ? normalizeMarkdown(renderChildren($, bodyEl, ctx)) : cleanWs($el.text());
      const quoted = inner
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
      return `\n\n> **${header}**\n${quoted}\n\n`;
    }
  }

  if (tag === "blockquote") {
    if (!ctx.includeQuotes) return "\n[Quote]\n";
    const inner = normalizeMarkdown(renderChildren($, el, ctx));
    if (!inner) return "";
    const quoted = inner
      .split("\n")
      .map((line) => (line ? `> ${line}` : ">"))
      .join("\n");
    return `\n\n${quoted}\n\n`;
  }

  if (tag === "pre") {
    const codeBody = extractCodeText($, el).replace(/^\n+|\n+$/g, "");
    return `\n\n\`\`\`\n${codeBody}\n\`\`\`\n\n`;
  }

  if (tag === "code") {
    const c = $el.text();
    return c ? `\`${c}\`` : "";
  }

  if (tag === "table") {
    return renderTable($, el, ctx);
  }

  if (tag === "br") return "\n";
  if (tag === "hr") return "\n\n---\n\n";

  if (tag === "img") {
    const rawSrc = ($el.attr("data-src") || $el.attr("src") || "").trim();
    if (!rawSrc || rawSrc.startsWith("data:")) return "";
    const abs = absolutizeUrl(rawSrc, FORUM_BASE);
    const alt = cleanWs($el.attr("alt") || $el.attr("title") || "");
    if (
      isSmileyOrUiImage($el, abs) &&
      !classes.has("ipb-attach") &&
      !classes.has("attach-img") &&
      !classes.has("attach")
    ) {
      return alt;
    }
    const attachId = extractAttachId(abs, $el.attr("attach_id"));
    const meta = attachId !== undefined ? ctx.thumbMeta.get(attachId) : undefined;
    const width = parsePositiveInt($el.attr("width")) ?? meta?.width;
    const height = parsePositiveInt($el.attr("height")) ?? meta?.height;
    addImageCandidate(ctx, {
      url: abs,
      ...(attachId !== undefined ? { attach_id: attachId } : {}),
      ...(alt ? { alt } : {}),
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
      ...(meta?.size_label ? { size_label: meta.size_label } : {}),
    });
    return `![${alt || "image"}](${abs})`;
  }

  if (tag === "a") {
    const hrefRaw = ($el.attr("href") || "").trim();
    if (!hrefRaw || hrefRaw.startsWith("#") || hrefRaw.startsWith("javascript:")) {
      return renderChildren($, el, ctx);
    }
    const abs = absolutizeUrl(hrefRaw, FORUM_BASE);
    const isDlLink = /\/dl\/post\/\d+\//i.test(abs) || /[?&]act=attach\b/i.test(abs);
    const childImg = $el.children("img").first();

    // Linked image thumbnail (e.g. <a href=".../dl/post/123/img.jpg"><img src=".../s/thumb.jpg"></a>)
    if (childImg.length && (isDlLink || IMAGE_EXT_RE.test(abs))) {
      const thumbRaw = (childImg.attr("data-src") || childImg.attr("src") || "").trim();
      const thumbUrl = thumbRaw && !thumbRaw.startsWith("data:") ? absolutizeUrl(thumbRaw, FORUM_BASE) : undefined;
      const alt = cleanWs(childImg.attr("alt") || $el.attr("title") || "");
      const imgIdAttr = childImg.attr("id") || "";
      const idFromImgAttr = imgIdAttr.match(/ipb-attach-img-(\d+)/)?.[1];
      const attachId = extractAttachId(abs, childImg.attr("attach_id") || idFromImgAttr);
      const meta = attachId !== undefined ? ctx.thumbMeta.get(attachId) : undefined;
      addImageCandidate(ctx, {
        url: abs,
        ...(thumbUrl && thumbUrl !== abs ? { thumbnail_url: thumbUrl } : {}),
        ...(attachId !== undefined ? { attach_id: attachId } : {}),
        ...(alt ? { alt } : {}),
        ...(meta?.width ? { width: meta.width } : {}),
        ...(meta?.height ? { height: meta.height } : {}),
        ...(meta?.size_label ? { size_label: meta.size_label } : {}),
      });
      if (isDlLink) {
        const filename = alt || decodeSafeFilename(abs) || `attachment_${attachId ?? "image"}`;
        addAttachment(ctx, {
          ...(attachId !== undefined ? { id: attachId } : {}),
          filename,
          url: abs,
          ...(meta?.size_label ? { size: meta.size_label } : {}),
          is_image: true,
          ...(thumbUrl && thumbUrl !== abs ? { thumbnail_url: thumbUrl } : {}),
        });
      }
      return `![${alt || "image"}](${abs})`;
    }

    const inner = renderChildren($, el, ctx);
    const label = cleanWs(inner) || cleanWs($el.attr("title") || "") || abs;

    if (isDlLink) {
      const attachId = extractAttachId(abs);
      const filename = label !== abs ? label : decodeSafeFilename(abs) || `attachment_${attachId ?? "file"}`;
      const isImage = IMAGE_EXT_RE.test(filename) || IMAGE_EXT_RE.test(abs);
      const siblingText = getFollowingTextSnippet($, el);
      const sizeMatch = siblingText.match(/\(\s*([\d.,]+\s*(?:Б|КБ|МБ|ГБ|B|KB|MB|GB))\s*\)/i);
      const dlMatch = siblingText.match(/скачиваний\s*:\s*(\d+)/i);
      addAttachment(ctx, {
        ...(attachId !== undefined ? { id: attachId } : {}),
        filename,
        url: abs,
        ...(sizeMatch ? { size: cleanWs(sizeMatch[1]) } : {}),
        ...(dlMatch ? { downloads: Number(dlMatch[1]) } : {}),
        ...(isImage ? { is_image: true } : {}),
      });
      if (isImage) {
        addImageCandidate(ctx, {
          url: abs,
          ...(attachId !== undefined ? { attach_id: attachId } : {}),
          alt: filename,
        });
      }
    }

    return label === abs ? abs : `[${label}](${abs})`;
  }

  if (tag === "s" || tag === "del" || tag === "strike" || /line-through/i.test($el.attr("style") || "")) {
    const inner = renderChildren($, el, ctx);
    const trimmed = inner.trim();
    if (!trimmed) return inner;
    return inner.includes("\n") ? inner : `~~${trimmed}~~`;
  }

  if (tag === "b" || tag === "strong") {
    const inner = renderChildren($, el, ctx);
    const trimmed = inner.trim();
    return trimmed && !inner.includes("\n") ? `**${trimmed}**` : inner;
  }

  if (tag === "i" || tag === "em") {
    const inner = renderChildren($, el, ctx);
    const trimmed = inner.trim();
    return trimmed && !inner.includes("\n") ? `*${trimmed}*` : inner;
  }

  if (/^h[1-6]$/.test(tag)) {
    const level = Number(tag[1]);
    const text = cleanWs(renderChildren($, el, ctx));
    return text ? `\n\n${"#".repeat(level)} ${text}\n\n` : "";
  }

  if (tag === "ul" || tag === "ol") {
    const indent = "  ".repeat(ctx.listDepth);
    const nextCtx: QmsRenderContext = { ...ctx, listDepth: ctx.listDepth + 1 };
    const lines: string[] = [];
    let idx = 0;
    $el.children("li").each((_, li) => {
      idx += 1;
      const rendered = normalizeMarkdown(renderChildren($, li, nextCtx));
      if (!rendered) return;
      const prefix = `${idx}. `;
      const parts = rendered.split("\n");
      lines.push(`${indent}${prefix}${parts[0]}`);
      for (let i = 1; i < parts.length; i++) {
        lines.push(parts[i] ? `${indent}  ${parts[i]}` : "");
      }
    });
    if (lines.length === 0) return "";
    return ctx.listDepth === 0 ? `\n\n${lines.join("\n")}\n\n` : `\n${lines.join("\n")}`;
  }

  if (tag === "p") {
    const inner = renderChildren($, el, ctx);
    return inner.trim() ? `\n\n${inner.trim()}\n\n` : "";
  }

  if (tag === "div") {
    const inner = renderChildren($, el, ctx);
    return inner.trim() ? `\n${inner}\n` : "";
  }

  return renderChildren($, el, ctx);
}

function decodeSafeFilename(url: string): string | undefined {
  try {
    const u = new URL(url);
    const last = u.pathname.split("/").filter(Boolean).pop();
    if (!last) return undefined;
    try {
      return decodeURIComponent(last);
    } catch {
      return last;
    }
  } catch {
    return undefined;
  }
}

function getFollowingTextSnippet($: cheerio.CheerioAPI, el: Element): string {
  let out = "";
  let sib = el.next;
  let steps = 0;
  while (sib && steps < 4) {
    if (sib.type === "text") {
      out += (sib as { data?: string }).data ?? "";
    } else if (sib.type === "tag") {
      const tag = (sib as Element).tagName.toLowerCase();
      if (tag === "br" || tag === "a" || tag === "div" || tag === "p") break;
      out += $(sib).text();
    }
    sib = sib.next;
    steps += 1;
  }
  return out;
}

function extractContactName($item: cheerio.Cheerio<AnyNode>, memberId: number): string {
  const directSelectors = [
    "strong",
    "b",
    ".nick",
    ".username",
    ".user-name",
    ".name",
    ".title",
    ".list-group-item-heading",
  ];
  for (const sel of directSelectors) {
    const node = $item.find(sel).first();
    if (node.length) {
      const txt = cleanWs(node.text());
      if (txt) return txt;
    }
  }

  const cloned = $item.clone();
  cloned
    .find(
      ".bage, .badge, .count, .unread-count, .avatar, .avatar-wrap, .check-item, label.check-item, input, .remove, .del, .delete, .btn, button, i, svg, script, style",
    )
    .remove();
  const stripped = cleanWs(cloned.text());
  if (stripped) return stripped;

  const titleAttr = cleanWs($item.attr("title") || "");
  if (titleAttr) return titleAttr;

  return memberId === 0 ? "4PDA System" : `User #${memberId}`;
}

/**
 * Parses QMS contact list from either:
 * - Fast fragment (`GET ?act=qms-xhr&action=userlist`)
 * - Full QMS page (`GET ?act=qms`, scoped to `#contacts`)
 */
export function parseQmsContacts(html: string): QmsContact[] {
  const $ = cheerio.load(html);
  const contactsRoot = $("#contacts").first();
  const scope: cheerio.Cheerio<AnyNode> = contactsRoot.length ? contactsRoot : $.root();
  const seen = new Set<number>();
  const contacts: QmsContact[] = [];

  scope.find("[data-member-id]").each((_, node) => {
    const $el = $(node);
    const hrefRaw = $el.is("a") ? $el.attr("href") : $el.find('a[href*="act=qms"]').first().attr("href");
    const memberId = parseNonNegInt($el.attr("data-member-id")) ?? extractQueryInt(hrefRaw, "mid");
    if (memberId === undefined || seen.has(memberId)) return;
    seen.add(memberId);

    const unreadAttr = parseNonNegInt($el.attr("data-unread-count"));
    let unreadCount = unreadAttr;
    if (unreadCount === undefined) {
      // 4PDA live QMS HTML literally spells `.bage` (without 'd') alongside `.badge`
      const badgeTxt = cleanWs($el.find(".bage, .badge, .unread-count, .count").first().text());
      const m = badgeTxt.match(/\d+/);
      unreadCount = m ? Number(m[0]) : 0;
    }

    const avatar = extractAvatarUrl($, $el);
    const username = extractContactName($el, memberId);
    const url = hrefRaw ? absolutizeUrl(hrefRaw, FORUM_BASE) : `${FORUM_BASE}?act=qms&mid=${memberId}`;

    contacts.push({
      member_id: memberId,
      username,
      ...(avatar ? { avatar } : {}),
      unread_count: unreadCount,
      url,
    });
  });

  return contacts;
}

function findContactNameInPage($: cheerio.CheerioAPI, memberId?: number): string | undefined {
  if (memberId === undefined) return undefined;
  const item = $(`#contacts [data-member-id="${memberId}"]`).first();
  if (!item.length) return undefined;
  return extractContactName(item, memberId);
}

/**
 * Parses QMS dialog list from `GET ?act=qms&mid={uid}` or `GET ?act=qms&search=...`.
 */
export function parseQmsDialogs(html: string, memberId?: number): QmsDialog[] {
  const $ = cheerio.load(html);
  const bodyRoot = $("#body").first();
  const scope: cheerio.Cheerio<AnyNode> = bodyRoot.length ? bodyRoot : $.root();

  let pageMemberId = memberId;
  if (pageMemberId === undefined) {
    const selected = $("#contacts [data-member-id].selected, #contacts [data-member-id].active").first();
    pageMemberId =
      parseNonNegInt(selected.attr("data-member-id")) ??
      parseNonNegInt(scope.find('input[name="mid"]').first().attr("value"));
  }
  const pageUsername =
    findContactNameInPage($, pageMemberId) ||
    cleanWs(scope.find('.nav-top a[href*="showuser="], .qms-header a[href*="showuser="]').first().text()) ||
    undefined;

  let nodes = scope.find("[data-thread-id]").not("form");
  if (!nodes.length) {
    // Strictly match `&t=` / `?t=` (NOT `t=` which matches `act=qms`) and exclude nav/search chrome
    nodes = scope
      .find('a[href*="&t="], a[href*="?t="]')
      .not(".navbar, .navbar *, #qms-search-form, #qms-search-form *");
  }

  const seen = new Set<number>();
  const dialogs: QmsDialog[] = [];

  nodes.each((_, node) => {
    const $el = $(node);
    const link = $el.is("a") ? $el : $el.find('a[href*="&t="], a[href*="?t="]').first();
    const hrefRaw = link.attr("href") || $el.attr("href");
    const threadId = parsePositiveInt($el.attr("data-thread-id")) ?? extractQueryInt(hrefRaw, "t");
    if (threadId === undefined || seen.has(threadId)) return;
    seen.add(threadId);

    const itemMemberId = parseNonNegInt($el.attr("data-member-id")) ?? extractQueryInt(hrefRaw, "mid") ?? pageMemberId;

    let itemUsername =
      cleanWs($el.attr("data-username") || $el.attr("data-nick") || "") ||
      cleanWs($el.find('a[href*="showuser="], .username, .user-name, .nick, .author').first().text()) ||
      undefined;
    if (!itemUsername && itemMemberId !== undefined) {
      itemUsername =
        itemMemberId === pageMemberId && pageUsername ? pageUsername : findContactNameInPage($, itemMemberId);
    }

    const lastMessageId =
      parsePositiveInt($el.attr("data-last-q-id")) ??
      parsePositiveInt($el.attr("data-last-msg-id")) ??
      parsePositiveInt($el.attr("data-last-message-id"));

    let unreadCount = parseNonNegInt($el.attr("data-unread-count"));
    if (unreadCount === undefined) {
      const unreadBadge = $el
        .find(".unread-count, .badge-unread, .badge.unread, .bage.unread, span.unread, b.unread, .bage, .badge, .count")
        .first();
      if (unreadBadge.length) {
        const m = cleanWs(unreadBadge.text()).match(/\d+/);
        unreadCount = m ? Number(m[0]) : 0;
      } else {
        unreadCount = 0;
      }
    }

    const date =
      cleanWs($el.find(".date, .time, time, .last-date, .msg-date, .text-muted").first().text()) || undefined;

    let title = "";
    const titleSelectors = [
      ".thread-title",
      ".title",
      ".subject",
      ".list-group-item-heading",
      "strong",
      "b",
      "a.thread-link",
    ];
    for (const sel of titleSelectors) {
      const tNode = $el.find(sel).first();
      if (tNode.length) {
        const cloned = tNode.clone();
        cloned.find(".bage, .badge, .count, .unread-count, .date, .time, .check-item, label.check-item").remove();
        const txt = cleanWs(cloned.text());
        if (txt) {
          title = txt;
          break;
        }
      }
    }
    if (!title) {
      const target = link.length ? link.clone() : $el.clone();
      target
        .find(
          ".bage, .badge, .count, .unread-count, .date, .time, time, .last-date, .msg-date, .text-muted, .username, .user-name, .nick, .author, .avatar, .avatar-wrap, .check-item, label.check-item, input, button, .remove, .del, script, style",
        )
        .remove();
      title = cleanWs(target.text()) || cleanWs($el.attr("title") || "") || `Dialog #${threadId}`;
    }

    const url = hrefRaw
      ? absolutizeUrl(hrefRaw, FORUM_BASE)
      : `${FORUM_BASE}?act=qms${itemMemberId !== undefined ? `&mid=${itemMemberId}` : ""}&t=${threadId}`;

    dialogs.push({
      thread_id: threadId,
      title,
      ...(itemMemberId !== undefined ? { member_id: itemMemberId } : {}),
      ...(itemUsername ? { username: itemUsername } : {}),
      ...(lastMessageId !== undefined ? { last_message_id: lastMessageId } : {}),
      unread_count: unreadCount,
      ...(date ? { date } : {}),
      url,
    });
  });

  return dialogs;
}

function combineDateWithTime(dayHeader: string | undefined, rawTime: string | undefined): string | undefined {
  const t = rawTime ? cleanWs(rawTime) : "";
  const d = dayHeader ? cleanWs(dayHeader) : "";
  if (!t) return d || undefined;
  if (/\d{1,2}\.\d{1,2}|\d{4}-\d{2}|сегодня|вчера/i.test(t)) return t;
  if (d) return `${d}, ${t}`;
  return t;
}

function extractMessageRowId($msg: cheerio.Cheerio<AnyNode>): number | undefined {
  const attrId = parsePositiveInt($msg.attr("data-message-id"));
  if (attrId !== undefined) return attrId;
  const domId = $msg.attr("id") || "";
  const m = domId.match(/^row-msg-(\d+)$/);
  return m ? Number(m[1]) : undefined;
}

/**
 * Parses QMS messages from `GET ?act=qms&mid={uid}&t={tid}` or XHR message HTML fragments.
 */
export function parseQmsMessages(html: string, options: ParseQmsMessagesOptions = {}): QmsThreadResult {
  const $ = cheerio.load(html);
  const bodyRoot = $("#body").first();
  const scope: cheerio.Cheerio<AnyNode> = bodyRoot.length ? bodyRoot : $.root();
  const thumbMeta = collectThumbMeta(html);

  const threadForm = scope.find("form#thread-form, form[data-thread-id]").first();
  const formAction = threadForm.attr("action") || "";

  const threadId =
    parsePositiveInt(threadForm.attr("data-thread-id")) ??
    parsePositiveInt(threadForm.find('input[name="t"]').first().attr("value")) ??
    extractQueryInt(formAction, "t") ??
    parsePositiveInt(scope.find("[data-thread-id]").first().attr("data-thread-id")) ??
    options.thread_id ??
    0;

  let memberId =
    parseNonNegInt(threadForm.attr("data-member-id")) ??
    parseNonNegInt(threadForm.find('input[name="mid"]').first().attr("value")) ??
    extractQueryInt(formAction, "mid") ??
    parseNonNegInt(
      $("#contacts [data-member-id].selected, #contacts [data-member-id].active").first().attr("data-member-id"),
    ) ??
    options.member_id;

  if (memberId === undefined) {
    const headerUserLink = scope
      .find('.nav-top a[href*="showuser="], .qms-header a[href*="showuser="], .thread-header a[href*="showuser="]')
      .first();
    memberId = extractQueryInt(headerUserLink.attr("href"), "showuser");
  }

  let threadTitle =
    cleanWs(
      scope
        .find(".thread-title, .qms-thread-title, .nav-top .title, .panel-title, h1, h2, h3")
        .not("#contacts *")
        .first()
        .text(),
    ) || undefined;
  if (!threadTitle) {
    const docTitle = cleanWs($("title").first().text())
      .replace(/\s*[-—|]\s*4PDA.*$/i, "")
      .replace(/^QMS\s*[-—:]\s*/i, "")
      .trim();
    if (docTitle && !/^(?:QMS|Личные сообщения)$/i.test(docTitle)) {
      threadTitle = docTitle;
    }
  }

  let username =
    cleanWs(
      scope
        .find(
          '.nav-top a[href*="showuser="], .qms-header a[href*="showuser="], .thread-header a[href*="showuser="], .partner-name',
        )
        .first()
        .text(),
    ) ||
    findContactNameInPage($, memberId) ||
    options.username ||
    undefined;
  if (username === "") username = undefined;

  const includeQuotes = options.include_quotes ?? true;
  const maxMsgLen = options.max_message_length ?? options.max_text_length ?? 0;

  // Match `[data-message-id]` and live 4PDA `[id^="row-msg-"]` message row containers
  const msgSelector = '[data-message-id], [id^="row-msg-"]';

  // Track day headers (e.g. <div class="date">26.11.2026</div>) preceding messages
  const dayByMsgNode = new Map<Element, string>();
  scope.find(msgSelector).each((_, msgNode) => {
    const parent = (msgNode as Element).parent;
    if (!parent || !("children" in parent)) return;
    let currentDay: string | undefined;
    for (const sib of parent.children || []) {
      if (sib.type !== "tag") continue;
      const sibEl = sib as Element;
      const $sib = $(sibEl);
      if (extractMessageRowId($sib) !== undefined) {
        if (currentDay && !dayByMsgNode.has(sibEl)) {
          dayByMsgNode.set(sibEl, currentDay);
        }
      } else if (
        $sib.hasClass("date") ||
        $sib.hasClass("date-separator") ||
        $sib.hasClass("day-divider") ||
        $sib.find(".date-text").length > 0
      ) {
        const dTxt = cleanWs($sib.text());
        if (dTxt) currentDay = dTxt;
      }
    }
  });

  const seen = new Set<number>();
  const messages: QmsMessage[] = [];

  scope.find(msgSelector).each((_, node) => {
    const msgEl = node as Element;
    const $msg = $(msgEl);
    const messageId = extractMessageRowId($msg);
    if (messageId === undefined || seen.has(messageId)) return;
    seen.add(messageId);

    const isOwn =
      $msg.hasClass("our-message") || $msg.find(".our-message").length > 0 || $msg.closest(".our-message").length > 0;

    const unreadAttr = $msg.attr("data-unread-status");
    let isUnread: boolean;
    if (unreadAttr === "1") {
      isUnread = true;
    } else if (unreadAttr === "0") {
      isUnread = false;
    } else {
      isUnread = $msg.find(".read-status.unread").length > 0 || $msg.hasClass("unread");
    }

    const rawTime = cleanWs(
      $msg.find(".date, .time, .msg-date, .message-date, time, .time-block, .post-date").first().text(),
    );
    const date = combineDateWithTime(dayByMsgNode.get(msgEl), rawTime);

    const ctx: QmsRenderContext = {
      includeQuotes,
      listDepth: 0,
      images: new Map(),
      attachments: new Map(),
      thumbMeta,
    };

    const bodyCandidates = $msg.find(
      ".msg-content, .message-content, .message-body, .postcolor, .msg-text, div.content",
    );
    let rendered = "";
    if (bodyCandidates.length) {
      rendered = normalizeMarkdown(renderChildren($, bodyCandidates.first()[0] as Element, ctx));
    } else {
      const cloned = $msg.clone();
      cloned
        .find(
          ".date, .time, .msg-date, .message-date, time, .time-block, .post-date, .read-status, .avatar, .avatar-wrap, .check-item, label.check-item, .bage, .badge, .msg-header, .author, .nick, input, button, script, style",
        )
        .remove();
      rendered = normalizeMarkdown(renderChildren($, cloned[0] as Element, ctx));
    }

    // Also scan explicit attachment containers outside the body container (if any)
    $msg
      .find(
        '.attachments a[href*="/dl/post/"], .attach-list a[href*="/dl/post/"], .attachments a[href*="act=attach"], .attach-list a[href*="act=attach"]',
      )
      .each((__, aNode) => {
        const $a = $(aNode);
        const href = ($a.attr("href") || "").trim();
        if (!href) return;
        const abs = absolutizeUrl(href, FORUM_BASE);
        const attachId = extractAttachId(abs);
        const img = $a.find("img").first();
        const thumbRaw = img.length ? (img.attr("data-src") || img.attr("src") || "").trim() : "";
        const thumbUrl = thumbRaw && !thumbRaw.startsWith("data:") ? absolutizeUrl(thumbRaw, FORUM_BASE) : undefined;
        const filename =
          cleanWs($a.attr("title") || img.attr("alt") || $a.text()) ||
          decodeSafeFilename(abs) ||
          `attachment_${attachId ?? "file"}`;
        const isImage = Boolean(img.length) || IMAGE_EXT_RE.test(filename) || IMAGE_EXT_RE.test(abs);
        addAttachment(ctx, {
          ...(attachId !== undefined ? { id: attachId } : {}),
          filename,
          url: abs,
          ...(isImage ? { is_image: true } : {}),
          ...(thumbUrl && thumbUrl !== abs ? { thumbnail_url: thumbUrl } : {}),
        });
        if (isImage) {
          addImageCandidate(ctx, {
            url: abs,
            ...(thumbUrl && thumbUrl !== abs ? { thumbnail_url: thumbUrl } : {}),
            ...(attachId !== undefined ? { attach_id: attachId } : {}),
            alt: filename,
          });
        }
      });

    let text = rendered;
    let textTruncated: boolean | undefined;
    let textLength: number | undefined;
    if (maxMsgLen > 0) {
      const tr = truncateText(text, maxMsgLen);
      text = tr.text;
      if (tr.truncated) {
        textTruncated = true;
        textLength = tr.originalLength;
      }
    }

    const images = Array.from(ctx.images.values());
    const attachments = Array.from(ctx.attachments.values());

    messages.push({
      message_id: messageId,
      is_own: isOwn,
      is_unread: isUnread,
      ...(date ? { date } : {}),
      text,
      ...(textTruncated ? { text_truncated: true, text_length: textLength } : {}),
      ...(images.length ? { images } : {}),
      ...(attachments.length ? { attachments } : {}),
    });
  });

  return {
    thread_id: threadId,
    ...(threadTitle ? { thread_title: threadTitle } : {}),
    ...(memberId !== undefined ? { member_id: memberId } : {}),
    ...(username ? { username } : {}),
    messages,
  };
}

function stripXhrCommentWrapper(raw: string): string {
  let s = raw.trim();
  if (s.startsWith("<!--")) s = s.slice(4).trim();
  if (s.endsWith("-->")) s = s.slice(0, -3).trim();
  if (s.startsWith("/*")) s = s.slice(2);
  if (s.endsWith("*/")) s = s.slice(0, -2);
  return s.trim();
}

function extractXhrSection($: cheerio.CheerioAPI, id: string): string {
  const el = $(`#${id}`).first()[0] as Element | undefined;
  if (!el) return "";
  const comments: string[] = [];
  for (const child of el.children || []) {
    if (child.type === "comment") {
      comments.push((child as { data?: string }).data ?? "");
    }
  }
  if (comments.length > 0) {
    return stripXhrCommentWrapper(comments.join(""));
  }
  return stripXhrCommentWrapper($(el).html() || "");
}

/**
 * Parses `act=qms-xhr` HTML envelope containing:
 * - `<div id="xhrData"><!--/*{...}*\/--></div>`
 * - `<div id="xhrContent"><!--/*...*\/--></div>`
 */
export function parseQmsXhrEnvelope(html: string): QmsXhrEnvelope {
  const trimmed = html.trim();
  if (!trimmed) {
    return { data: null, content_html: "" };
  }

  const $ = cheerio.load(trimmed);
  const hasXhrData = $("#xhrData").length > 0;
  const hasXhrContent = $("#xhrContent").length > 0;

  let data: Record<string, unknown> | null = null;
  let contentHtml = "";

  if (hasXhrData || hasXhrContent) {
    const rawData = extractXhrSection($, "xhrData");
    if (rawData) {
      try {
        const parsed: unknown = JSON.parse(rawData);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          data = parsed as Record<string, unknown>;
        } else if (parsed !== null && parsed !== undefined) {
          data = { value: parsed };
        }
      } catch {
        data = null;
      }
    }
    contentHtml = extractXhrSection($, "xhrContent");
    return { data, content_html: contentHtml };
  }

  // Fallback if caller received raw JSON directly
  if (trimmed.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return { data: parsed as Record<string, unknown>, content_html: "" };
      }
    } catch {
      // Fall through to returning raw HTML content
    }
  }

  return { data: null, content_html: trimmed };
}

/**
 * Parses `GET ?act=qms-xhr&action=autocomplete-username&q=...` CP1251-decoded JSON array:
 * `[[uid, "nick", groupId, "<span style='background-image:url(...)'></span> nick"], ...]`
 */
export function parseQmsAutocomplete(body: string): QmsAutocompleteUser[] {
  const trimmed = body.replace(/^\uFEFF/, "").trim();
  if (!trimmed) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) return [];

  const users: QmsAutocompleteUser[] = [];
  const seen = new Set<number>();

  for (const item of parsed) {
    if (Array.isArray(item)) {
      const uid = parsePositiveInt(String(item[0] ?? ""));
      const rawName = String(item[1] ?? "");
      const username = decodeHtmlEntitiesIfNeeded(rawName);
      if (uid === undefined || !username || seen.has(uid)) continue;
      seen.add(uid);

      const groupId = item.length > 2 ? parseNonNegInt(String(item[2] ?? "")) : undefined;
      let avatar: string | undefined;
      if (item.length > 3 && typeof item[3] === "string" && item[3].trim()) {
        const htmlFrag = item[3];
        avatar = extractCssBgUrl(htmlFrag);
        if (!avatar) {
          const $frag = cheerio.load(htmlFrag);
          const imgSrc = ($frag("img").first().attr("src") || "").trim();
          if (imgSrc && !imgSrc.startsWith("data:")) {
            avatar = absolutizeUrl(imgSrc, FORUM_BASE);
          }
        }
      }

      users.push({
        user_id: uid,
        username,
        ...(groupId !== undefined ? { group_id: groupId } : {}),
        ...(avatar ? { avatar } : {}),
      });
    } else if (item && typeof item === "object") {
      const obj = item as Record<string, unknown>;
      const uid = parsePositiveInt(String(obj.user_id ?? obj.id ?? obj.mid ?? ""));
      const username = decodeHtmlEntitiesIfNeeded(String(obj.username ?? obj.name ?? obj.nick ?? ""));
      if (uid === undefined || !username || seen.has(uid)) continue;
      seen.add(uid);
      const groupId = parseNonNegInt(String(obj.group_id ?? obj.group ?? ""));
      const rawAvatar = typeof obj.avatar === "string" ? obj.avatar.trim() : "";
      const avatar = rawAvatar && !rawAvatar.startsWith("data:") ? absolutizeUrl(rawAvatar, FORUM_BASE) : undefined;
      users.push({
        user_id: uid,
        username,
        ...(groupId !== undefined ? { group_id: groupId } : {}),
        ...(avatar ? { avatar } : {}),
      });
    }
  }

  return users;
}

/**
 * Parses `GET ?act=qms&settings=blacklist` into `{ user_id, username }[]`.
 */
export function parseQmsBlacklist(html: string): QmsBlacklistUser[] {
  const $ = cheerio.load(html);
  const formRoot = $("#blacklist-form, form[action*='blacklist']").first();
  const bodyRoot = $("#body").first();
  const scope: cheerio.Cheerio<AnyNode> = formRoot.length ? formRoot : bodyRoot.length ? bodyRoot : $.root();

  const seen = new Set<number>();
  const users: QmsBlacklistUser[] = [];

  const pushUser = (uid: number | undefined, rawName: string) => {
    if (uid === undefined || uid <= 0 || seen.has(uid)) return;
    const username = cleanWs(rawName) || `User #${uid}`;
    seen.add(uid);
    users.push({ user_id: uid, username });
  };

  // Strategy 1: checkboxes `name="user-id[{uid}]"` (verified 4PDA blacklist delete form)
  scope.find('input[name^="user-id["]').each((_, inputNode) => {
    const $input = $(inputNode);
    const nameAttr = $input.attr("name") || "";
    const m = nameAttr.match(/user-id\[(\d+)\]/);
    const uid = parsePositiveInt($input.attr("value")) ?? (m ? Number(m[1]) : undefined);
    if (uid === undefined) return;

    let username = "";
    const inputId = $input.attr("id");
    if (inputId) {
      username = cleanWs(scope.find(`label[for="${inputId}"]`).first().text());
    }
    if (!username) {
      const parentLabel = $input.closest("label");
      if (parentLabel.length) {
        const cloned = parentLabel.clone();
        cloned.find("input, button").remove();
        username = cleanWs(cloned.text());
      }
    }
    if (!username) {
      const row = $input.closest("li, tr, .list-group-item, .blacklist-item, div");
      if (row.length) {
        username =
          cleanWs(row.find('a[href*="showuser="], .nick, .username, strong, b').first().text()) ||
          (() => {
            const cloned = row.clone();
            cloned.find("input, button, .btn, .remove, .del, script, style").remove();
            return cleanWs(cloned.text());
          })();
      }
    }
    pushUser(uid, username);
  });

  // Strategy 2: `[data-user-id]` or `[data-member-id]` items inside blacklist scope (excluding #contacts)
  if (users.length === 0) {
    scope
      .find("[data-user-id], [data-member-id]")
      .not("#contacts, #contacts *")
      .each((_, node) => {
        const $el = $(node);
        const uid = parsePositiveInt($el.attr("data-user-id")) ?? parsePositiveInt($el.attr("data-member-id"));
        if (uid === undefined) return;
        const username =
          cleanWs($el.find('a[href*="showuser="], .nick, .username, strong, b').first().text()) ||
          (() => {
            const cloned = $el.clone();
            cloned.find("input, button, .btn, .remove, .del, .avatar, script, style").remove();
            return cleanWs(cloned.text());
          })();
        pushUser(uid, username);
      });
  }

  // Strategy 3: `a[href*="showuser="]` inside blacklist form / body lists
  if (users.length === 0) {
    scope
      .find('a[href*="showuser="]')
      .not("#contacts, #contacts *")
      .each((_, aNode) => {
        const $a = $(aNode);
        const uid = extractQueryInt($a.attr("href"), "showuser");
        const username = cleanWs($a.text());
        if (uid !== undefined && username) {
          pushUser(uid, username);
        }
      });
  }

  return users;
}
