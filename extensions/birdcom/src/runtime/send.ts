import { environment, LocalStorage } from "@raycast/api";
import { createHash, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { lock } from "proper-lockfile";
import { birdRequest, WorkspaceChangedError } from "./auth";
import { BirdError } from "./client";
import type { Route, Values } from "./types";

const replayWindow = 3 * 60 * 60 * 1000;
interface PendingSend {
  key: string;
  createdAt: number;
  credentialKind?: "key" | "oauth";
}
export class SendReconciliationError extends Error {
  constructor(
    public storageKey: string,
    message: string,
  ) {
    super(message);
  }
}
export class ExpiredSendError extends SendReconciliationError {
  constructor(storageKey: string) {
    super(
      storageKey,
      "An earlier send of this message is still unconfirmed and Bird's three-hour replay window has ended. Check delivery in Bird before starting a new send.",
    );
  }
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, child]) => [name, canonical(child)]),
    );
  return value;
}

export async function sendMessage(
  operation: Route,
  input: Values,
  workspaceId: string,
  startNew = false,
): Promise<Values> {
  if (!workspaceId) throw new Error("Review the workspace before sending.");
  const body = canonical(input) as Values;
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([workspaceId, operation.name, body]))
    .digest("hex");
  const storageKey = `pending-send:${fingerprint}`;
  // Commands can overlap across processes. Own the pending record through
  // preflight, submission and cleanup; an overlapping action must not send.
  await mkdir(environment.supportPath, { recursive: true });
  const release = await lock(join(environment.supportPath, `send-${fingerprint}`), {
    realpath: false,
    stale: 60_000,
    retries: 0,
  }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ELOCKED")
      throw new Error("This message is already being submitted. Wait for that attempt before trying again.");
    throw error;
  });
  try {
    if (startNew) await LocalStorage.removeItem(storageKey);
    return await sendClaimedMessage(operation, body, workspaceId, storageKey);
  } finally {
    // Lock cleanup must not turn a known acceptance into a failed-send report.
    await release().catch(() => undefined);
  }
}

async function sendClaimedMessage(
  operation: Route,
  body: Values,
  workspaceId: string,
  storageKey: string,
): Promise<Values> {
  const stored = await LocalStorage.getItem<string>(storageKey);
  const pending: PendingSend = stored ? JSON.parse(stored) : { key: randomUUID(), createdAt: Date.now() };
  if (stored && Date.now() - pending.createdAt >= replayWindow) throw new ExpiredSendError(storageKey);
  let result: Values;
  try {
    result = await birdRequest(
      operation,
      {
        body,
        idempotencyKey: pending.key,
      },
      workspaceId,
      async (credentialKind) => {
        // SMS replay scopes include mutable API-key resource limits. OAuth has
        // no such limits; only OAuth-to-OAuth retries have a known equal scope.
        if (
          stored &&
          operation.name === "sms.send" &&
          (pending.credentialKind !== "oauth" || credentialKind !== "oauth")
        )
          throw new SendReconciliationError(
            storageKey,
            "The earlier SMS is unconfirmed and its access-key limits may have changed. Check delivery in Bird before explicitly starting a new send.",
          );
        pending.credentialKind = credentialKind;
        // Store no message or credential: only the fingerprint, replay key,
        // timestamp and credential kind needed to assess a later retry.
        await LocalStorage.setItem(storageKey, JSON.stringify(pending));
      },
    );
  } catch (error) {
    // A refusal on a retry says nothing about an earlier uncertain attempt.
    // Keep that attempt's key until acceptance or an explicit new-send choice.
    if (
      !stored &&
      (error instanceof WorkspaceChangedError ||
        (error instanceof BirdError &&
          ([400, 401, 402, 403, 404, 422].includes(error.status) || (error.status === 429 && error.code === "E01003"))))
    )
      await LocalStorage.removeItem(storageKey);
    throw error;
  }
  // Acceptance is already known. A storage cleanup failure must not turn this
  // into a misleading send failure or invite another attempt.
  await LocalStorage.removeItem(storageKey).catch(() => undefined);
  return result;
}
