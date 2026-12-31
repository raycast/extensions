import { Tool } from "@raycast/api";
import {
  assertWritableObject,
  convertFieldValues,
  describeObject,
  displayValue,
  FieldValue,
  orgConfirmationValue,
  resolveWriteTarget,
  salesforceErrorText,
} from "../lib/ai-tools";

type Input = {
  /** The object's API name, such as Lead, Contact, Account, Opportunity, Case, Task or a custom object like Invoice__c. */
  objectName: string;
  /** The fields to set, by API name from describe-object, with values as text. Include every required field. */
  fields: FieldValue[];
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

async function plan(input: Input) {
  const target = await resolveWriteTarget(input.org);
  assertWritableObject(input.objectName.trim());
  const description = await describeObject(target.org, target.conn, input.objectName.trim());
  assertWritableObject(description.name);
  const values = convertFieldValues(description, input.fields, "create");
  return { target, description, values };
}

/** Shown before the tool runs. The user must accept it; a plan that can't work is shown as such, never skipped. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  try {
    const { target, description, values } = await plan(input);
    if (target.blockedReason) return { message: `This can't run: ${target.blockedReason}` };
    return {
      message: `Create this ${description.label} in ${target.org.label}?`,
      info: [
        { name: "Org", value: orgConfirmationValue(target) },
        { name: "Object", value: description.name },
        ...values.map((v) => ({ name: v.label, value: displayValue(v.value) })),
      ],
    };
  } catch (error) {
    return { message: `This will fail: ${error instanceof Error ? error.message : String(error)}` };
  }
};

/**
 * Create one Salesforce record. The user sees every field and confirms before it's created. Call describe-object
 * first for exact field names and required fields. Changes to production orgs are off unless the user allowed them.
 */
export default async function tool(input: Input) {
  const { target, description, values } = await plan(input);
  if (target.blockedReason) throw new Error(target.blockedReason);
  const record = Object.fromEntries(values.map((v) => [v.name, v.value]));
  let id: string;
  try {
    const result = await target.conn.sobject(description.name).create(record);
    if (!result.success) throw new Error(result.errors.map((e) => salesforceErrorText(e)).join("; "));
    id = result.id;
  } catch (error) {
    throw new Error(`Couldn't create the ${description.label}: ${salesforceErrorText(error)}`);
  }
  return {
    org: target.org.label,
    orgType: target.orgType,
    created: description.name,
    id,
    url: `${target.org.org.instanceUrl}/lightning/r/${description.name}/${id}/view`,
  };
}
