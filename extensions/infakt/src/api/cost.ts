import {
  PendingTaskError,
  ResponseError,
  UnreadableAnswerError,
  apiRequest,
  changeOnce,
  postOnce,
} from "@/api/request";
import type { CostAttachment, CostDetails, CostObject } from "@/types/cost";

const UPLOAD_UNCONFIRMED = "Check your costs in inFakt before uploading this file again";

type CostRef = Pick<CostObject, "uuid">;

type ChangeResult = { entities?: { uuid: string; status?: string; errors?: string[] }[] };
type UploadResult = { entities?: { success?: boolean; document_scan_uuid?: string }[] };

/** Changes one cost. The endpoints take many at once and answer separately for each of them. */
async function changeCost({ uuid }: CostRef, action: string, method: "POST" | "PUT" | "DELETE", body?: object) {
  const { entities } = await changeOnce<ChangeResult>(`/documents/costs/${action}.json?uuids=${uuid}`, {
    method,
    body,
  });
  if (!Array.isArray(entities)) throw new PendingTaskError();

  // inFakt leaves out a cost it did not find, and still calls it a success.
  const result = entities.find((entity) => entity.uuid === uuid);
  if (!result) throw new Error("inFakt did not find this cost");
  if (result.status !== "success") throw new ResponseError(200, { entities: [result] });
}

/** For changes that may correct a tax return. inFakt can refuse them without saying why. */
async function changeAccounts(...change: Parameters<typeof changeCost>) {
  try {
    await changeCost(...change);
  } catch (error) {
    if (!(error instanceof ResponseError) || error.status !== 200 || error.reason) throw error;
    throw new Error("inFakt refused this change. If it affects a filed tax return, make it in the inFakt web app.");
  }
}

export const ApiCost = {
  async get(uuid: string) {
    const cost = await apiRequest<CostDetails>(`/documents/costs/${uuid}.json`);
    // Its due date may be sent back to inFakt, so it has to be this very cost.
    if (cost.uuid !== uuid || !Array.isArray(cost.statuses)) throw new UnreadableAnswerError();
    return cost;
  },
  /** `paidOn` is yyyy-MM-dd. */
  setAsPaid(cost: CostRef, paidOn: string) {
    return changeAccounts(cost, "paid_many", "PUT", { paid_on: paidOn });
  },
  /**
   * inFakt takes a due date together with this change, and sets it to today when there is none.
   * So the cost is read first to keep the date it has. Returns that date. `today` is yyyy-MM-dd.
   */
  async setAsUnpaid(cost: CostRef, today: string) {
    const { due_date } = await ApiCost.get(cost.uuid);
    // Without a date inFakt sends null. When it sends nothing, the date it has is unknown and must not be replaced.
    if (due_date === undefined) throw new UnreadableAnswerError();
    await changeAccounts(cost, "unpaid_many", "PUT", { paid_on: due_date ?? today });
    return due_date;
  },
  addNote(cost: CostRef, content: string) {
    return changeCost(cost, "create_note_many", "POST", { content });
  },
  /** inFakt adds the extension of the file by itself. */
  rename(cost: CostRef, fileName: string) {
    return changeCost(cost, "update_file_name_many", "PUT", { file_name: fileName });
  },
  setCategory(cost: CostRef, categoryId: string) {
    return changeCost(cost, "assign_cost_category_many", "POST", { cost_category_id: categoryId });
  },
  /** Deletes the files of the cost too. */
  delete(cost: CostRef) {
    return changeAccounts(cost, "destroy_many", "DELETE");
  },
  /** Adds a file that waits in inFakt to become a cost. Returns its uuid. */
  async upload(name: string, content: Uint8Array) {
    const form = new FormData();
    form.append("uploads[]", new Blob([new Uint8Array(content)]), name);

    const { entities } = await postOnce<UploadResult>("/documents/costs/upload.json", form, UPLOAD_UNCONFIRMED);
    const file = entities?.[0];

    // inFakt can refuse a file and still answer with 201.
    if (file?.success === false) throw new Error("inFakt did not accept this file");
    // Anything else, such as an empty answer, does not say whether inFakt has the file.
    if (!file?.success || !file.document_scan_uuid) throw new PendingTaskError(UPLOAD_UNCONFIRMED);
    return file.document_scan_uuid;
  },
  /** The file is on another server, which must not get the API key. */
  async downloadFile({ file_url }: CostAttachment): Promise<Uint8Array> {
    if (new URL(file_url).protocol !== "https:") throw new Error("inFakt returned a file link without https");

    const response = await fetch(file_url);
    if (!response.ok) throw new Error(`The file could not be downloaded (${response.status})`);
    if (response.headers.get("Content-Type")?.includes("text/html")) {
      throw new Error("inFakt returned a page instead of the file");
    }

    return new Uint8Array(await response.arrayBuffer());
  },
};
