import { Icon, type List } from "@raycast/api";
import { bookfaceRecordId, markdownLinks, parseCsvRecords, type MarkdownLink } from "./csv";
import { avatarIcon, companyUrl, logoIcon, plain, relativeDate, specified, userUrl } from "./format";
import {
  batchMeta,
  batchTag,
  label,
  linkMeta,
  partnerMeta,
  recordDeeplink,
  recordMarkdownLink,
  statusMeta,
  type RecordModel,
  type RecordRef,
} from "./model";
import { SEARCH_TYPE_ICONS, type SearchFilter } from "./types";
import { runYc, truncate, type YcResult } from "./yc";

// Searching ONE type goes through `yc tools run search.<type>`, which pages
// (`limit` up to 200, `page` from 0) and reports `total_count`. The untyped
// `yc search` returns at most 10 items and takes no --limit. Measured on
// yc 0.0.32. The typed results come back as CSV (`csv_results`), except
// search.staff, which returns JSON objects.

export type CsvSpec = {
  format: "csv";
  tool: string;
  filters?: Record<string, string[]>;
  // Added to the list fetch only; the CSV export keeps yc's default columns.
  extraFields?: string;
  // Used in export filenames: yc-<query>-<fileSlug>-….csv
  fileSlug: string;
  toModel: (r: Record<string, string>) => RecordModel;
};
type StaffSpec = { format: "staff"; tool: string; toModel: (s: StaffMember) => RecordModel };
export type TypedSpec = CsvSpec | StaffSpec;

// `status` splits YC companies from the rest ("Not YC").
const YC_STATUSES = ["Active", "Inactive", "Acquired", "Public"];

// "Gustaf" or "Gustaf, Jared"; cleanCell already turned "Unspecified" into "".
const splitPartners = (cell: string | undefined): string[] => specified(cell?.split(", "));

const firstLink = (cell: string | undefined): MarkdownLink | undefined => (cell ? markdownLinks(cell)[0] : undefined);

// A markdown link to a Bookface person or company, as a RecordRef. Only a
// /user/<id> or /company/<id> URL on Bookface counts.
function refFromLink(link: MarkdownLink | undefined, kind: RecordRef["kind"], name?: string): RecordRef | undefined {
  const id = link ? bookfaceRecordId(link.url, kind) : undefined;
  return link && id ? { kind, id, name: name ?? link.text, url: link.url } : undefined;
}

const userRefs = (cell: string | undefined): RecordRef[] =>
  (cell ? markdownLinks(cell) : []).flatMap((l) => refFromLink(l, "user") ?? []);

// Experience cells: [{"link":"[Product Hunt](…/company/697)"}, {"link":"Weekend Fund"}]
function experiences(cell: string | undefined): string[] {
  try {
    const parsed = JSON.parse(cell ?? "") as Array<{ link?: string }>;
    return Array.isArray(parsed) ? parsed.map((e) => e.link ?? "").filter(Boolean) : [];
  } catch {
    return [];
  }
}

function companyModel(r: Record<string, string>): RecordModel {
  const id = Number(r.id);
  const url = firstLink(r.link)?.url ?? companyUrl(id);
  const industries = specified(r.industries?.split(", "));
  const partners = splitPartners(r.partners);
  const lines = [`# ${plain(r.name)}`];
  if (r.one_liner) lines.push("", `*${plain(r.one_liner)}*`);
  if (r.long_description) lines.push("", r.long_description);
  const founders = userRefs(r["active_founders.link"]);
  if (founders.length) lines.push("", "## Founders", ...founders.map((f) => `- **${recordMarkdownLink(f)}**`));
  const website = r.website && /^https?:/.test(r.website) ? r.website : undefined;
  return {
    kind: "company",
    id,
    title: r.name,
    url,
    icon: logoIcon(r.small_logo_thumb_url, SEARCH_TYPE_ICONS.yc_company),
    viewTitle: "View Company",
    markdown: lines.join("\n"),
    metadata: [
      ...batchMeta(r.batch ? [r.batch] : []),
      ...statusMeta(r.status),
      ...label("Location", r.current_location),
      ...label("Industries", industries.join(", ")),
      // yc reports 0 for an unknown team size.
      ...label("Team Size", r.team_size === "0" ? "" : r.team_size),
      ...partnerMeta(partners),
      ...(website ? linkMeta("Website", website.replace(/^https?:\/\//, ""), website) : []),
    ],
    related: founders,
    partners,
    copies: [
      { title: "Copy Company Name", content: r.name },
      ...(r.one_liner ? [{ title: "Copy One-Liner", content: r.one_liner }] : []),
    ],
    subtitle: r.one_liner || industries[0] || "",
    accessories: batchTag(r.batch),
    ref: { kind: "company", id, name: r.name, url },
  };
}

function founderModel(r: Record<string, string>): RecordModel {
  const id = Number(r.id);
  const name = `${r.first_name} ${r.last_name}`.trim();
  const url = firstLink(r.link)?.url ?? userUrl(id);
  const batch = specified(r.batches?.split(", "))[0];
  const partners = splitPartners(r.partners);
  const current = experiences(r.current_experiences);
  const past = experiences(r.past_experiences);
  // A company with a Bookface link links to it; others stay text.
  const show = (e: string) => {
    const link = firstLink(e);
    const company = refFromLink(link, "company");
    return `- ${company ? recordMarkdownLink(company) : plain(link?.text ?? e)}`;
  };
  const lines = [`# ${plain(name)}`];
  if (current.length) lines.push("", "## Current", ...current.map(show));
  if (past.length) lines.push("", "## Past", ...past.slice(0, 6).map(show));
  const related = new Map<number, RecordRef>();
  for (const e of [...current, ...past]) {
    const company = refFromLink(firstLink(e), "company");
    if (company && !related.has(company.id)) related.set(company.id, company);
  }
  return {
    kind: "user",
    id,
    title: name,
    url,
    icon: avatarIcon(r.avatar_thumb, SEARCH_TYPE_ICONS.user),
    viewTitle: "View Profile",
    markdown: lines.join("\n"),
    metadata: [...batchMeta(batch ? [batch] : []), ...label("Location", r.current_location), ...partnerMeta(partners)],
    related: [...related.values()],
    partners,
    copies: [{ title: "Copy Name", content: name }],
    subtitle: r.company,
    accessories: batchTag(batch),
    ref: { kind: "user", id, name, url },
  };
}

function postModel(r: Record<string, string>): RecordModel {
  const isComment = r.item_type === "Comment";
  const link = firstLink(r.link);
  const title = link?.text ?? `Post ${r.id}`;
  const author = firstLink(r["user.link"]);
  const authorRef = refFromLink(author, "user");
  const companyRef = refFromLink(firstLink(r["user.company.link"]), "company");
  const posted = r.posted_at ? relativeDate(r.posted_at) : "";
  const views = r.views_count ? Number(r.views_count).toLocaleString() : "";
  const accessories: List.Item.Accessory[] = [];
  if (views) accessories.push({ text: `${views} views` });
  if (posted) accessories.push({ text: posted });
  return {
    kind: isComment ? "comment" : "post",
    id: Number(r.id),
    title,
    url: link?.url ?? `https://bookface.ycombinator.com/posts/${r.id}`,
    icon: avatarIcon(r["user.avatar_thumb"], SEARCH_TYPE_ICONS.post),
    viewTitle: isComment ? "View Comment" : "View Post",
    markdown: [`# ${plain(title)}`, "", r.body ?? ""].join("\n"),
    metadata: [
      ...(author ? linkMeta("Author", author.text, authorRef ? recordDeeplink(authorRef) : author.url) : []),
      ...label("Posted", posted),
      ...label("Views", views),
      ...label("Comments", r.comment_count),
    ],
    related: [authorRef, companyRef].filter((ref): ref is RecordRef => ref !== undefined),
    copies: [
      { title: "Copy Post Title", content: title },
      ...(r.body ? [{ title: "Copy Post Body", content: r.body }] : []),
    ],
    subtitle: author?.text ?? "",
    accessories,
  };
}

function dealModel(r: Record<string, string>): RecordModel {
  const link = firstLink(r.link);
  const title = link?.text ?? r.company_name;
  return {
    kind: "deal",
    id: Number(r.id),
    title,
    url: link?.url ?? `https://bookface.ycombinator.com/deals/${r.id}`,
    icon: SEARCH_TYPE_ICONS.deal,
    viewTitle: "View Deal",
    markdown: `# ${plain(title)}`,
    metadata: label("Company", r.company_name),
    related: [],
    copies: [{ title: "Copy Company Name", content: r.company_name }],
    subtitle: r.company_name === title ? "" : r.company_name,
    accessories: [],
  };
}

function libraryModel(r: Record<string, string>): RecordModel {
  const title = r["displayed_attributes.title"];
  const description = r["displayed_attributes.description"];
  const category = r["displayed_attributes.categories"]?.split(", ")[0];
  const lines = [`# ${plain(title)}`];
  if (description) lines.push("", `*${plain(description)}*`);
  if (r["displayed_attributes.excerpt"]) lines.push("", r["displayed_attributes.excerpt"]);
  return {
    kind: "startup_library",
    id: Number(r["displayed_attributes.id"]),
    title,
    url: firstLink(r["displayed_attributes.link"])?.url ?? "https://www.ycombinator.com/library",
    icon: SEARCH_TYPE_ICONS.startup_library,
    viewTitle: "View Article",
    markdown: lines.join("\n"),
    metadata: label("Category", category),
    related: [],
    copies: [{ title: "Copy Article Title", content: title }],
    subtitle: description ? truncate(description, 120) : "",
    accessories: category ? [{ text: category }] : [],
  };
}

export type StaffMember = {
  id: number;
  name: string;
  title?: string;
  email?: string;
  link?: string;
  teams?: string[];
  executive_assistants?: Array<{ id: number; name: string; link?: string }>;
};

// Person refs come from the record's /user/<id> link, never from the staff
// row's own `id`: the session cache is keyed by user id, so a different id
// space would open the wrong person. Measured on 0.0.32 the two agree
// (Garry Tan: id 678, link /user/678), but only the link is the user id.
const staffRef = (link: string | undefined, name: string) => refFromLink(firstLink(link), "user", name);

function staffModel(s: StaffMember): RecordModel {
  const ref = staffRef(s.link, s.name);
  const teams = specified(s.teams);
  return {
    kind: "staff",
    id: s.id,
    title: s.name,
    url: ref?.url ?? "https://bookface.ycombinator.com/directory",
    icon: Icon.PersonCircle,
    viewTitle: "View Profile",
    markdown: `# ${plain(s.name)}`,
    metadata: [
      ...label("Title", s.title),
      // The staff search exists for YC contact lookups; its email is the work address.
      ...(s.email ? linkMeta("Email", s.email, `mailto:${s.email}`) : []),
      ...(teams.length ? [{ type: "tags" as const, title: "Teams", tags: teams.map((t) => ({ text: t })) }] : []),
    ],
    related: (s.executive_assistants ?? []).flatMap((ea) => staffRef(ea.link, ea.name) ?? []),
    copies: [{ title: "Copy Name", content: s.name }],
    subtitle: s.title ?? "",
    accessories: [],
    ref,
  };
}

const COMPANY_EXTRAS = "small_logo_thumb_url,long_description,industries,current_location,website,team_size";

// Types without an entry (schools, employers, knowledge base) have no typed
// search: picking one filters the untyped results instead.
export const TYPED_SEARCH: Partial<Record<SearchFilter, TypedSpec>> = {
  yc_company: {
    format: "csv",
    tool: "search.companies",
    filters: { status: YC_STATUSES },
    extraFields: COMPANY_EXTRAS,
    fileSlug: "yc-companies",
    toModel: companyModel,
  },
  non_yc_company: {
    format: "csv",
    tool: "search.companies",
    filters: { status: ["Not YC"] },
    extraFields: COMPANY_EXTRAS,
    fileSlug: "non-yc-companies",
    toModel: companyModel,
  },
  user: {
    format: "csv",
    tool: "search.founders",
    extraFields: "avatar_thumb,current_location",
    fileSlug: "founders",
    toModel: founderModel,
  },
  post: {
    format: "csv",
    tool: "search.forum",
    extraFields: "views_count,comment_count,user.avatar_thumb",
    fileSlug: "posts",
    toModel: postModel,
  },
  deal: { format: "csv", tool: "search.deals", fileSlug: "deals", toModel: dealModel },
  startup_library: {
    format: "csv",
    tool: "search.startup_library",
    fileSlug: "startup-library",
    toModel: libraryModel,
  },
  staff: { format: "staff", tool: "search.staff", toModel: staffModel },
};

type ToolEnvelope = {
  result?: {
    count?: number;
    total_count?: number;
    csv_results?: string;
    staff?: StaffMember[];
  };
};

function runTool(
  spec: TypedSpec,
  input: Record<string, unknown>,
  options?: { retry?: boolean },
): Promise<YcResult<ToolEnvelope>> {
  const body = { ...input, ...(spec.format === "csv" && spec.filters ? { filters: spec.filters } : {}) };
  return runYc<ToolEnvelope>(["tools", "run", spec.tool, "--input", JSON.stringify(body), "--json"], options);
}

export type TypedPage = { models: RecordModel[]; count: number; total: number };

export async function runTypedSearch(
  spec: TypedSpec,
  query: string,
  page: number,
  limit: number,
): Promise<YcResult<TypedPage>> {
  const extra = spec.format === "csv" && spec.extraFields ? { extra_fields: spec.extraFields } : {};
  const result = await runTool(spec, { query, limit, page, ...extra });
  if (!result.ok) return result;
  const r = result.data.result ?? {};
  const models =
    spec.format === "staff"
      ? (r.staff ?? []).map(spec.toModel)
      : parseCsvRecords(r.csv_results ?? "").map(spec.toModel);
  return { ok: true, data: { models, count: r.count ?? models.length, total: r.total_count ?? models.length } };
}

// The most rows yc returns per page. Measured on 0.0.32: limit 1000 still
// returns 200.
export const CSV_PAGE_SIZE = 200;

export type CsvPage = { csv: string; count: number; total: number };

// One page of raw CSV for export, with yc's default columns. The export waits
// out a 429 itself, so runYc's own short retry is off.
export async function runTypedCsvPage(spec: CsvSpec, query: string, page: number): Promise<YcResult<CsvPage>> {
  const result = await runTool(spec, { query, limit: CSV_PAGE_SIZE, page }, { retry: false });
  if (!result.ok) return result;
  const count = result.data.result?.count ?? 0;
  const csv = result.data.result?.csv_results ?? "";
  if (count > 0 && !csv.trim()) return { ok: false, kind: "error", message: "No CSV data returned." };
  return { ok: true, data: { csv, count, total: result.data.result?.total_count ?? 0 } };
}

export function csvSpecFor(filter: SearchFilter | undefined): CsvSpec | undefined {
  const spec = filter ? TYPED_SEARCH[filter] : undefined;
  return spec?.format === "csv" ? spec : undefined;
}
