import { isActivityIcon } from "daily-karte";
import type { ChartRecord } from "./activity-views";
import { MAX_DURATION } from "./activity-views";
import { ServiceError, requestJSON } from "./http";
import type { Session } from "../types";

type Field = { stringValue?: string; integerValue?: string; nullValue?: null };
type ReturnedDocument = { name?: string; fields?: Record<string, Field> };
const fields = ["id", "cardId", "name", "icon", "color", "start", "end"] as const;
const activityColors = new Set(["sage", "amber", "rose", "blue", "lavender"]);
const validId = /^[a-zA-Z0-9_-]{1,128}$/;
const parseMs = (f: Field | undefined) => {
  const raw = f?.integerValue;
  return typeof raw === "string" && /^-?\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : NaN;
};
function decode(d: ReturnedDocument, prefix: string): ChartRecord {
  const f = d?.fields ?? {};
  const id = f.id?.stringValue,
    cardId = f.cardId?.stringValue,
    name = f.name?.stringValue,
    icon = f.icon?.stringValue,
    color = f.color?.stringValue;
  const start = f.start && Object.hasOwn(f.start, "nullValue") && f.start.nullValue === null ? null : parseMs(f.start);
  const end = parseMs(f.end);
  if (
    !id ||
    !validId.test(id) ||
    /^__.*__$/.test(id) ||
    d.name !== prefix + id ||
    !cardId ||
    cardId.length > 128 ||
    !name?.trim() ||
    name.length > 32 ||
    !isActivityIcon(icon) ||
    !color ||
    !activityColors.has(color) ||
    !Number.isSafeInteger(end) ||
    (start !== null && (!Number.isSafeInteger(start) || start >= end || end - start > MAX_DURATION))
  ) {
    throw new Error("A cloud activity has an invalid format.");
  }
  return { id, cardId, name, icon, color: color as ChartRecord["color"], start, end };
}
// Widgets need activity estimates only. Never fetch notes or card definitions.
// Firestore runQuery uses POST for a read-only request; there is no write path.
export async function readWidgetRecords(
  session: Pick<Session, "config" | "uid" | "idToken">,
  from: number,
  through: number,
  request = requestJSON,
): Promise<ChartRecord[]> {
  const { config, uid, idToken } = session;
  if (
    !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(config.projectId) ||
    !uid ||
    /[/.]/.test(uid) ||
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(through) ||
    from > through ||
    through - from > 8 * MAX_DURATION
  ) {
    throw new Error("The activity window is invalid.");
  }
  const database = `projects/${config.projectId}/databases/(default)`;
  const filter = (op: string, n: number) => ({
    fieldFilter: { field: { fieldPath: "end" }, op, value: { integerValue: String(n) } },
  });
  const rows = await request<{ document?: ReturnedDocument; error?: { status: string } }[]>(
    `https://firestore.googleapis.com/v1/${database}/documents/users/${encodeURIComponent(uid)}:runQuery`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        structuredQuery: {
          select: { fields: fields.map((fieldPath) => ({ fieldPath })) },
          from: [{ collectionId: "entries" }],
          where: {
            compositeFilter: {
              op: "AND",
              filters: [filter("GREATER_THAN_OR_EQUAL", from), filter("LESS_THAN_OR_EQUAL", through)],
            },
          },
        },
      }),
    },
  );
  if (!Array.isArray(rows)) throw new Error("The cloud returned an invalid activity list.");
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    if (row.error) throw new ServiceError(row.error.status);
    if (!row.document) return [];
    const record = decode(row.document, `${database}/documents/users/${uid}/entries/`);
    if (seen.has(record.id) || record.end < from || record.end > through)
      throw new Error("The cloud returned an inconsistent activity list.");
    seen.add(record.id);
    return [record];
  });
}
