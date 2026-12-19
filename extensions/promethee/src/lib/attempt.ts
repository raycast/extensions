import { CLIENT_REQUEST_ID_MAX } from "../api/config";

/** Reuses an id while the payload stays the same, so a retry does not create a duplicate. */
export class AttemptId {
  private key = "";
  private id = "";

  next(payload: unknown): string {
    const key = JSON.stringify(payload);
    if (key !== this.key || !this.id) {
      this.key = key;
      this.id = crypto.randomUUID().slice(0, CLIENT_REQUEST_ID_MAX);
    }
    return this.id;
  }
}
