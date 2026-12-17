import { Tool } from "@raycast/api";
import {
  assertWritableObject,
  convertFieldValues,
  describeObject,
  displayValue,
  extractRecordId,
  FieldValue,
  objectForId,
  orgConfirmationValue,
  resolveWriteTarget,
  salesforceErrorText,
} from "../lib/ai-tools";

type Input = {
  /** The record's ID, or a Lightning record link containing it. */
  recordId: string;
  /** The fields to change, by API name from describe-object, with the new values as text. An empty value clears the field. */
  fields: FieldValue[];
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

const NAME_FIELDS = ["Name", "CaseNumber", "Subject", "Title"];

async function plan(input: Input) {
  const id = extractRecordId(input.recordId);
  if (!id) throw new Error("That doesn't look like a Salesforce record ID.");
  const target = await resolveWriteTarget(input.org);
  const object = await objectForId(target.org, target.conn, id);
  assertWritableObject(object.name);
  const description = await describeObject(target.org, target.conn, object.name);
  const values = convertFieldValues(description, input.fields, "update");
  const nameFields = NAME_FIELDS.filter((n) => description.fields.some((f) => f.name === n));
  const select = [...new Set(["Id", ...nameFields, ...values.map((v) => v.name)])];
  const current = await target.conn.query<Record<string, unknown>>(
    `SELECT ${select.join(", ")} FROM ${object.name} WHERE Id = '${id}' LIMIT 1`,
  );
  const before = current.records[0];
  if (!before) throw new Error(`No ${object.label} with ID ${id} in ${target.org.label}.`);
  const recordName =
    nameFields
      .map((n) => before[n])
      .filter(Boolean)
      .join(" · ") || id;
  return { id, target, object, values, before, recordName };
}

/** Shown before the tool runs, with each field's current and new value. Never skipped. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  try {
    const { id, target, object, values, before, recordName } = await plan(input);
    if (target.blockedReason) return { message: `This can't run: ${target.blockedReason}` };
    return {
      message: `Update ${object.label} "${recordName}" in ${target.org.label}?`,
      info: [
        { name: "Org", value: orgConfirmationValue(target) },
        { name: "Record", value: `${object.label} ${id}` },
        ...values.map((v) => ({
          name: v.label,
          value: `${displayValue(before[v.name])} → ${displayValue(v.value)}`,
        })),
      ],
    };
  } catch (error) {
    return { message: `This will fail: ${error instanceof Error ? error.message : String(error)}` };
  }
};

/**
 * Change fields on one existing Salesforce record. The user sees each field's old and new value and confirms
 * first. Call describe-object for exact field names. Changes to production orgs are off unless the user allowed them.
 */
export default async function tool(input: Input) {
  const { id, target, object, values, recordName } = await plan(input);
  if (target.blockedReason) throw new Error(target.blockedReason);
  try {
    const result = await target.conn
      .sobject(object.name)
      .update({ Id: id, ...Object.fromEntries(values.map((v) => [v.name, v.value])) });
    if (!result.success) throw new Error(result.errors.map((e) => salesforceErrorText(e)).join("; "));
  } catch (error) {
    throw new Error(`Couldn't update ${object.label} ${recordName}: ${salesforceErrorText(error)}`);
  }
  return {
    org: target.org.label,
    orgType: target.orgType,
    updated: object.name,
    id,
    name: recordName,
    fields: values.map((v) => v.name),
    url: `${target.org.org.instanceUrl}/lightning/r/${object.name}/${id}/view`,
  };
}
