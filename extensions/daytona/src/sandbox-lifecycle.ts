import type { DaytonaV2Client } from "@daytona/sdk";
import {
  ConflictError,
  ImageNotFoundError,
  QueueTimeoutError,
  RequestTimeoutError,
  type CreateSandboxOptions,
  type Sandbox,
} from "@daytona/sdk/v2";
import { randomUUID } from "node:crypto";
import { createDaytonaClient } from "./daytona-client";
import { getDaytonaPreferences, resolveDaytonaRegion } from "./daytona-preferences";

const HOUR_IN_SECONDS = 60 * 60;
const IDLE_TIMEOUT_SECONDS = 15 * 60;

// How long a command waits for a sandbox. A normal start takes a few seconds.
const READY_WAIT_SECONDS = 15;

// How long Daytona may keep a create or start waiting for free capacity. Its own default is one day,
// which could start a sandbox long after it was asked for.
const QUEUE_TIMEOUT_SECONDS = 15 * 60;

type CreateSandboxInput = Pick<CreateSandboxOptions, "name" | "resources"> & {
  image?: string;
  ephemeral?: boolean;
  lifetimeHours?: number;
};

/** Creates a sandbox. It can come back before it has started, for example while it waits for free capacity. */
export async function createSandbox(input: CreateSandboxInput = {}): Promise<Sandbox> {
  const { name, image, resources, ephemeral = false, lifetimeHours = 24 } = input;
  const preferences = getDaytonaPreferences();
  const daytona = createDaytonaClient(preferences);
  const action = ephemeral ? "delete" : "stop";

  try {
    return await daytona.create(image, {
      name,
      resources,
      region: resolveDaytonaRegion(preferences),
      persistent: !ephemeral,
      lifecyclePolicy: {
        timeoutSeconds: lifetimeHours * HOUR_IN_SECONDS,
        onTimeout: action,
        idleExpirySeconds: IDLE_TIMEOUT_SECONDS,
        onIdleTimeout: action,
      },
      waitSeconds: READY_WAIT_SECONDS,
      createTimeoutSeconds: QUEUE_TIMEOUT_SECONDS,
      // Without a key of its own, a create with a name that was used before returns the earlier sandbox.
      idempotencyKey: randomUUID(),
    });
  } catch (error) {
    if (image && error instanceof ImageNotFoundError && (await isV0Snapshot(daytona, image))) {
      throw new Error("Snapshots from Daytona v0 cannot be started yet. Make a new image with Create Image.");
    }
    throw error;
  }
}

// Daytona v2 lists a v0 snapshot as an image that is ready, but in an outdated format. Using it answers "not found".
async function isV0Snapshot(daytona: DaytonaV2Client, name: string): Promise<boolean> {
  const images = await daytona.images.list({ name }).catch(() => undefined);
  return images?.items.some((image) => image.formatOutdated) ?? false;
}

export function isResting(sandbox: Sandbox): boolean {
  return sandbox.state === "stopped" || sandbox.state === "paused";
}

/** Whether the sandbox waits for free capacity, or, if it is new, for its image. */
export function isWaitingToStart(sandbox: Sandbox): boolean {
  return sandbox.state === "queued" || (sandbox.startPending && isResting(sandbox));
}

/** Whether a create or a start is under way. */
export function isComingUp(sandbox: Sandbox): boolean {
  return sandbox.startPending || ["queued", "creating", "starting"].includes(sandbox.state);
}

/** Whether the sandbox has never started. Deleting it cancels its creation. */
export function isBeingCreated(sandbox: Sandbox): boolean {
  return isComingUp(sandbox) && !sandbox.startPending;
}

/**
 * Starts a stopped sandbox, or resumes a paused one. A start that is already under way is followed,
 * because Daytona refuses a second one. A sandbox that reads as started is started too, because a read
 * can be a moment behind: Daytona refuses that start if the sandbox is really running.
 *
 * Resolves to `false` when the sandbox has not started yet. The start then goes on without this command.
 */
export async function startSandbox(sandbox: Sandbox): Promise<boolean> {
  const options = { timeoutSeconds: READY_WAIT_SECONDS, queueTimeoutSeconds: QUEUE_TIMEOUT_SECONDS };

  try {
    if (isComingUp(sandbox)) {
      await sandbox.wait({ until: "started", timeoutSeconds: READY_WAIT_SECONDS });
    } else if (sandbox.state === "paused") {
      await sandbox.resume(options);
    } else {
      await sandbox.start(options);
    }
  } catch (error) {
    // A timeout only ends the wait, and a conflict can mean that the sandbox was started from elsewhere.
    if (!(error instanceof RequestTimeoutError || error instanceof ConflictError)) throw error;

    await sandbox.refreshData();
    if (sandbox.state !== "started" && !isComingUp(sandbox)) {
      const timedOutInQueue = error instanceof RequestTimeoutError && sandbox.lastError === "QUEUE_TIMEOUT";
      throw timedOutInQueue ? new QueueTimeoutError(sandbox.id, sandbox.state, { operation: "start" }) : error;
    }
  }

  return sandbox.state === "started";
}
