import { Action, ActionPanel, Form, Toast, open, showToast } from "@raycast/api";
import type { DaytonaV2Client } from "@daytona/sdk";
import { ImageBuilder, RequestTimeoutError } from "@daytona/sdk/v2";
import { createDaytonaClient } from "./daytona-client";
import { DASHBOARD_URL } from "./dashboard-url";
import { getDaytonaPreferences, resolveDaytonaRegion } from "./daytona-preferences";
import { setToastFailure } from "./daytona-toast";

type FormValues = {
  name?: string;
  image: string;
  entrypoint?: string;
};

const READY_TIMEOUT_SECONDS = 10 * 60;

// Daytona refuses "us" and "eu" as too broad for an image, but sandboxes in them can use an image from these regions.
const IMAGE_REGIONS = { us: "us-east", eu: "eu-central" };

async function waitForImage(daytona: DaytonaV2Client, id: string): Promise<"ready" | "pending"> {
  try {
    const image = await daytona.images.get(id, { wait: "ready", timeoutSeconds: READY_TIMEOUT_SECONDS });
    if (image.status !== "ready") {
      throw new Error(image.error ?? `The image is ${image.status}`);
    }
    return "ready";
  } catch (error) {
    // Only the wait ran out. Daytona goes on preparing the image.
    if (error instanceof RequestTimeoutError) return "pending";
    throw error;
  }
}

// The command keeps its v0 name, which saved hotkeys and aliases refer to.
export default function CreateImageCommand() {
  function generateImageName(): string {
    const randomSuffix = Math.random().toString(36).slice(2, 8);
    return `image-${Date.now()}-${randomSuffix}`;
  }

  function parseOptionalEntrypoint(value: string | undefined): string[] | undefined {
    const trimmed = value?.trim();
    if (!trimmed) return undefined;

    const parts = trimmed
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    return parts.length > 0 ? parts : undefined;
  }

  async function handleSubmit(values: FormValues) {
    const baseImage = values.image.trim();

    if (!baseImage) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Base image is required",
      });
      return;
    }

    const name = values.name?.trim() || generateImageName();
    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating image" });

    try {
      const preferences = getDaytonaPreferences();
      const daytona = createDaytonaClient(preferences);
      const region = resolveDaytonaRegion(preferences);
      const entrypoint = parseOptionalEntrypoint(values.entrypoint);
      const builder = ImageBuilder.fromRegistry(baseImage);

      const { id } = await daytona.images.build(entrypoint ? builder.entrypoint(...entrypoint) : builder, {
        name,
        // SDK 2.22 renames this option to `builderSandbox`, which 2.20 and 2.21 refuse.
        region: region && IMAGE_REGIONS[region],
      });
      const status = await waitForImage(daytona, id);

      toast.style = Toast.Style.Success;
      toast.title = status === "ready" ? "Image created" : "Image is still being prepared";
      toast.message = `${name} (${id})`;
      toast.primaryAction = {
        title: "Open in Dashboard",
        onAction: () => open(`${DASHBOARD_URL}/images`),
      };
    } catch (error) {
      setToastFailure(toast, "Failed to create image", error);
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Image" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Name" placeholder="my-awesome-image" />
      <Form.TextField id="image" title="Base Image" placeholder="Registry image (e.g. python:3.12-slim)" />
      <Form.Separator />
      <Form.TextField
        id="entrypoint"
        title="Entrypoint"
        placeholder="Comma-separated args, e.g. /bin/bash,-lc,echo hello"
      />
      <Form.Description text="Create Sandbox can use the image by its name. CPU, memory and disk are set there." />
    </Form>
  );
}
