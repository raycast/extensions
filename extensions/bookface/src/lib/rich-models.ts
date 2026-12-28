import { Color, type List } from "@raycast/api";
import { avatarIcon, companyUrl, fullName, logoIcon, plain, relativeDate, specified, userUrl } from "./format";
import {
  batchMeta,
  batchTag,
  label,
  linkMeta,
  recordDeeplink,
  recordMarkdownLink,
  type Meta,
  type RecordModel,
  type RecordRef,
} from "./model";
import { SEARCH_TYPE_ICONS, type Position, type SearchItem } from "./types";
import { truncate } from "./yc";

// Models for the untyped `yc search` results ("rich": prose, founders, roles,
// a post's top comment), one per item type.

function userRef(id: number, name: string, url?: string | null): RecordRef {
  return { kind: "user", id, name, url: url || userUrl(id) };
}

function companyRef(id: number, name: string, url?: string | null): RecordRef {
  return { kind: "company", id, name, url: url || companyUrl(id) };
}

function roleLine(p: Position): string {
  const role = p.title || p.role;
  const company =
    p.company_id && p.company_name
      ? recordMarkdownLink(companyRef(p.company_id, p.company_name))
      : plain(p.company_name ?? "Unknown");
  return `- **${company}**${role ? ` — ${plain(role)}` : ""}`;
}

export function modelFromItem(item: SearchItem): RecordModel {
  switch (item.type) {
    case "user": {
      const a = item.displayed_attributes;
      const name = fullName(a.first_name, a.last_name);
      const positions = a.all_positions ?? [];
      const current = positions.find((p) => !p.end_date) ?? positions[0];
      const batch = positions.find((p) => p.company_yc && p.company_batches?.length)?.company_batches?.[0];
      const yc = positions.filter((p) => p.company_yc);
      const otherAll = positions.filter((p) => !p.company_yc);
      const lines = [`# ${plain(name)}`];
      if (yc.length) lines.push("", "## YC Companies", ...yc.map(roleLine));
      if (otherAll.length) lines.push("", "## Other Roles", ...otherAll.slice(0, 6).map(roleLine));
      const related = new Map<number, RecordRef>();
      for (const p of [...yc, ...otherAll]) {
        if (p.company_id && p.company_name && !related.has(p.company_id)) {
          related.set(p.company_id, companyRef(p.company_id, p.company_name));
        }
      }
      return {
        kind: "user",
        id: a.id,
        title: name,
        url: item.path,
        icon: avatarIcon(a.avatar_thumb, SEARCH_TYPE_ICONS.user),
        viewTitle: "View Profile",
        markdown: lines.join("\n"),
        metadata: [
          ...batchMeta(batch ? [batch] : []),
          ...label("Location", a.current_location),
          ...label("Industries", specified(a.current_industry).join(", ")),
        ],
        related: [...related.values()],
        copies: [{ title: "Copy Name", content: name }],
        subtitle: current
          ? [current.title, current.company_name].filter(Boolean).join(" · ")
          : (a.current_location ?? ""),
        accessories: batchTag(batch),
        ref: userRef(a.id, name, item.path),
      };
    }
    case "yc_company":
    case "non_yc_company": {
      const a = item.displayed_attributes;
      const industries = specified(a.industries);
      const batches = specified(a.batches);
      const founders = (a.active_founders ?? []).map((f) => ({
        name: fullName(f.first_name, f.last_name),
        role: f.title || f.role,
        ref: f.user_id ? userRef(f.user_id, fullName(f.first_name, f.last_name), f.search_path) : undefined,
      }));
      const lines = [`# ${plain(a.name)}`];
      if (a.one_liner) lines.push("", `*${plain(a.one_liner)}*`);
      if (a.long_description) lines.push("", a.long_description);
      if (founders.length) {
        lines.push("", "## Founders");
        for (const f of founders) {
          const who = f.ref ? recordMarkdownLink(f.ref) : plain(f.name);
          lines.push(`- **${who}**${f.role ? ` — ${plain(f.role)}` : ""}`);
        }
      }
      return {
        kind: "company",
        id: a.id,
        title: a.name,
        url: item.path,
        icon: logoIcon(a.small_logo_thumb_url, SEARCH_TYPE_ICONS.yc_company),
        viewTitle: "View Company",
        markdown: lines.join("\n"),
        metadata: [
          ...batchMeta(batches),
          ...label("Location", a.all_locations),
          ...label("Industries", industries.join(", ")),
          ...label("Former Names", specified(a.former_names).join(", ")),
        ],
        related: founders.flatMap((f) => (f.ref ? [f.ref] : [])),
        copies: [
          { title: "Copy Company Name", content: a.name },
          ...(a.one_liner ? [{ title: "Copy One-Liner", content: a.one_liner }] : []),
        ],
        subtitle: a.one_liner || industries[0] || "",
        accessories: batchTag(batches[0]),
        ref: companyRef(a.id, a.name, item.path),
      };
    }
    case "school": {
      const a = item.displayed_attributes;
      const alumni = a.alumni ?? [];
      return {
        kind: "school",
        id: a.id,
        title: a.name,
        url: item.path,
        icon: SEARCH_TYPE_ICONS.school,
        viewTitle: "View School",
        markdown: `# ${plain(a.name)}`,
        metadata: label("Alumni on Bookface", alumni.length ? alumni.length.toLocaleString() : ""),
        related: alumni
          .flatMap((p) => (p.user_id ? [userRef(p.user_id, fullName(p.first_name, p.last_name), p.search_path)] : []))
          .slice(0, 20),
        copies: [{ title: "Copy School Name", content: a.name }],
        accessories: alumni.length ? [{ text: `${alumni.length.toLocaleString()} alumni` }] : [],
      };
    }
    case "post": {
      const a = item.displayed_attributes;
      const author = a.searchable_user;
      const lines = [`# ${plain(a.title)}`];
      if (a.body) lines.push("", a.body);
      if (a.top_comment?.body) {
        lines.push(
          "",
          "---",
          "",
          `**Top comment** — ${plain(a.top_comment.user?.name ?? "Unknown")}`,
          "",
          a.top_comment.body,
        );
      }
      const authorRef = author?.id ? userRef(author.id, author.name, author.search_path) : undefined;
      const related: RecordRef[] = [];
      if (authorRef) related.push(authorRef);
      if (author?.company) {
        const c = author.company;
        related.push(companyRef(c.id, c.name, c.search_path));
      }
      const commenter = a.top_comment?.user;
      if (commenter?.id && commenter.id !== author?.id) {
        related.push(userRef(commenter.id, commenter.name, commenter.search_path));
      }
      const accessories: List.Item.Accessory[] = [{ text: `${a.views_count.toLocaleString()} views` }];
      if (a.created_at) accessories.push({ text: relativeDate(a.created_at) });
      const authorMeta: Meta[] = authorRef?.name ? linkMeta("Author", authorRef.name, recordDeeplink(authorRef)) : [];
      return {
        kind: "post",
        id: a.id,
        title: a.title,
        url: item.path,
        icon: avatarIcon(author?.avatar_thumb, SEARCH_TYPE_ICONS.post),
        viewTitle: "View Post",
        markdown: lines.join("\n"),
        metadata: [
          ...authorMeta,
          ...label("Posted", a.created_at ? relativeDate(a.created_at) : ""),
          ...label("Views", a.views_count.toLocaleString()),
          ...label("Comments", a.comment_count.toLocaleString()),
        ],
        related,
        copies: [
          { title: "Copy Post Title", content: a.title },
          ...(a.body ? [{ title: "Copy Post Body", content: a.body }] : []),
        ],
        subtitle: author?.name ?? "",
        accessories,
      };
    }
    case "deal": {
      const a = item.displayed_attributes;
      const lines = [`# ${plain(a.title)}`];
      if (a.details) lines.push("", a.details);
      return {
        kind: "deal",
        id: a.id,
        title: a.title,
        url: item.path,
        icon: SEARCH_TYPE_ICONS.deal,
        viewTitle: "View Deal",
        markdown: lines.join("\n"),
        metadata: [
          ...label("Company", a.company_name),
          ...label("Collection", specified(a.collection).join(" · ")),
          ...(a.high_value
            ? [{ type: "tags" as const, title: "Value", tags: [{ text: "High Value", color: Color.Green }] }]
            : []),
        ],
        related: [],
        copies: [
          ...(a.details ? [{ title: "Copy Deal Details", content: a.details }] : []),
          { title: "Copy Company Name", content: a.company_name },
        ],
        subtitle: a.company_name,
        accessories: [
          ...(a.high_value ? [{ tag: { value: "High Value", color: Color.Green } }] : []),
          ...(a.collection?.[0] ? [{ text: a.collection[0] }] : []),
        ],
      };
    }
    case "employer": {
      const a = item.displayed_attributes;
      // logo_url points at an authenticated Bookface route, which renders as a
      // broken image, so employers keep the type icon.
      return {
        kind: "employer",
        id: a.id,
        title: a.name,
        url: item.path,
        icon: SEARCH_TYPE_ICONS.employer,
        viewTitle: "View Employer",
        markdown: `# ${plain(a.name)}`,
        metadata: [],
        related: [],
        copies: [{ title: "Copy Employer Name", content: a.name }],
        accessories: [],
      };
    }
    case "startup_library":
    case "knowledge_base": {
      const a = item.displayed_attributes;
      const category = a.categories?.[0] ?? a.parents?.[0]?.title;
      const lines = [`# ${plain(a.title)}`];
      if (a.description) lines.push("", `*${plain(a.description)}*`);
      if (a.body) lines.push("", a.body);
      return {
        kind: item.type,
        id: a.id,
        title: a.title,
        url: item.path,
        icon: SEARCH_TYPE_ICONS[item.type],
        viewTitle: "View Article",
        markdown: lines.join("\n"),
        metadata: label("Category", category),
        related: [],
        copies: [
          { title: "Copy Article Title", content: a.title },
          ...(a.description ? [{ title: "Copy Description", content: a.description }] : []),
        ],
        subtitle: a.description ? truncate(a.description, 120) : "",
        accessories: category ? [{ text: category }] : [],
      };
    }
  }
}
