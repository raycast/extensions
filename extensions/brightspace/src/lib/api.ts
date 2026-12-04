export type Course = {
  id: string;
  name: string;
  code?: string;
  url?: string;
  pinned: boolean;
};
export type Assignment = {
  id: string;
  courseId: string;
  courseName: string;
  title: string;
  description?: string;
  due?: string;
  courseUrl?: string;
};
type Fetcher = typeof fetch;
type Enrollment = {
  OrgUnit: { Id: number; Name: string; Code?: string; HomeUrl?: string };
  Access: { IsActive: boolean; CanAccess: boolean };
  PinDate?: string;
};
type Folder = {
  Id: number;
  Name: string;
  DueDate?: string;
  IsHidden?: boolean;
  CustomInstructions?: { Text?: string; Html?: string };
};

export function siteOrigin(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error(
      "Enter your school's HTTPS Brightspace site URL in Extension Preferences.",
    );
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== "/" && url.pathname !== "")
  )
    throw new Error(
      "Use only your Brightspace HTTPS site origin, for example https://school.brightspace.com.",
    );
  return url.origin;
}

export function siteLink(origin: string, value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, origin);
    if (url.origin === origin && !url.username && !url.password)
      return url.href;
  } catch {
    /* Invalid links are omitted. */
  }
}

export function dueDate(item: Assignment): Date | undefined {
  if (!item.due) return undefined;
  const value = new Date(item.due);
  return Number.isNaN(value.getTime()) ? undefined : value;
}

function plainText(value?: {
  Text?: string;
  Html?: string;
}): string | undefined {
  if (value?.Text) return value.Text;
  if (!value?.Html) return undefined;
  return value.Html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<(br\s*\/?|\/p|\/div)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .trim();
}

export class BrightspaceApi {
  private origin: string;
  constructor(
    site: string,
    private token: string,
    private lpVersion = "1.49",
    private leVersion = "1.82",
    private fetcher: Fetcher = fetch,
  ) {
    this.origin = siteOrigin(site);
    if (!/^\d+\.\d+$/.test(lpVersion) || !/^\d+\.\d+$/.test(leVersion))
      throw new Error(
        "API versions must use the format 1.49. Choose versions supported by your school.",
      );
  }

  private async request<T>(path: string, query?: URLSearchParams): Promise<T> {
    const response = await this.fetcher(
      `${this.origin}/d2l/api/${path}${query ? `?${query}` : ""}`,
      {
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(20_000),
        redirect: "error",
      },
    );
    if (!response.ok) {
      const messages: Record<number, string> = {
        401: "Brightspace authorization expired. Run Connect Brightspace again or update your authorized access token.",
        403: "Brightspace denied access. Your institution must approve the application's read-only scopes and your account must have course access.",
        404: "This Brightspace resource or API version is unavailable. Check the LP and LE API versions in Extension Preferences.",
        429: "Brightspace's request limit was reached. Wait a moment, then refresh.",
      };
      throw new Error(
        messages[response.status] ??
          `Brightspace request failed (${response.status}).`,
      );
    }
    const contentType = response.headers.get("content-type");
    if (contentType && !contentType.includes("json"))
      throw new Error(
        "Brightspace returned a sign-in page instead of API data. Check your OAuth access and site URL.",
      );
    return response.json() as Promise<T>;
  }

  async courses(active = true): Promise<Course[]> {
    const query = new URLSearchParams({
      isActive: String(active),
      canAccess: "true",
      orgUnitTypeId: "3",
    });
    const seen = new Set<string>();
    const items: Course[] = [];
    for (let page = 0; page < 200; page++) {
      const result = await this.request<{
        Items: Enrollment[];
        PagingInfo: { Bookmark?: string; HasMoreItems: boolean };
      }>(`lp/${this.lpVersion}/enrollments/myenrollments/`, query);
      if (
        !Array.isArray(result.Items) ||
        !result.PagingInfo ||
        typeof result.PagingInfo.HasMoreItems !== "boolean"
      )
        throw new Error("Brightspace returned unexpected enrollment data.");
      for (const item of result.Items) {
        if (
          !item.OrgUnit ||
          typeof item.OrgUnit.Name !== "string" ||
          typeof item.OrgUnit.Id !== "number"
        )
          throw new Error("Brightspace returned an invalid course.");
        if (!item.Access?.CanAccess) continue;
        items.push({
          id: String(item.OrgUnit.Id),
          name: item.OrgUnit.Name,
          code: item.OrgUnit.Code,
          url:
            siteLink(this.origin, item.OrgUnit.HomeUrl) ??
            `${this.origin}/d2l/home/${item.OrgUnit.Id}`,
          pinned: Boolean(item.PinDate),
        });
      }
      if (!result.PagingInfo.HasMoreItems)
        return items.sort(
          (a, b) =>
            Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name),
        );
      const next = result.PagingInfo.Bookmark;
      if (!next || seen.has(next))
        throw new Error(
          "Brightspace returned a missing or repeated paging bookmark.",
        );
      seen.add(next);
      query.set("bookmark", next);
    }
    throw new Error("Brightspace returned too many enrollment pages.");
  }

  async coursework(course: Course): Promise<Assignment[]> {
    const result = await this.request<Folder[]>(
      `le/${this.leVersion}/${encodeURIComponent(course.id)}/dropbox/folders/`,
    );
    if (!Array.isArray(result))
      throw new Error("Brightspace returned unexpected assignment data.");
    return result
      .filter((item) => !item.IsHidden)
      .map((item) => {
        if (typeof item.Id !== "number" || typeof item.Name !== "string")
          throw new Error("Brightspace returned an invalid assignment.");
        return {
          id: String(item.Id),
          courseId: course.id,
          courseName: course.name,
          title: item.Name,
          description: plainText(item.CustomInstructions),
          due: item.DueDate ?? undefined,
          courseUrl: course.url,
        };
      });
  }

  async assignments(courses: Course[]): Promise<{
    items: Assignment[];
    failures: { course: string; message: string }[];
  }> {
    const items: Assignment[] = [];
    const failures: { course: string; message: string }[] = [];
    for (let offset = 0; offset < courses.length; offset += 4) {
      const batch = courses.slice(offset, offset + 4);
      const results = await Promise.allSettled(
        batch.map((course) => this.coursework(course)),
      );
      results.forEach((result, index) => {
        if (result.status === "fulfilled") items.push(...result.value);
        else
          failures.push({
            course: batch[index].name,
            message:
              result.reason instanceof Error
                ? result.reason.message
                : "Assignments could not be loaded.",
          });
      });
    }
    return { items, failures };
  }
}
