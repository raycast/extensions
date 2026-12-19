import { Alert, confirmAlert } from "@raycast/api";
import { birdRequest } from "./auth";
import { route } from "./catalog";
import { display } from "./forms";
import type { Values } from "./types";

export async function deleteDomain(domain: Values, idempotencyKey: string): Promise<boolean> {
  const confirmed = await confirmAlert({
    title: `Delete ${display(domain.domain)}?`,
    message:
      "New emails from this domain will be rejected. Past messages and their statistics are kept. DNS records at your provider are not changed.",
    primaryAction: {
      title: "Delete Domain",
      style: Alert.ActionStyle.Destructive,
    },
  });
  if (!confirmed) return false;
  const operation = route("domains.delete");
  await birdRequest(operation, {
    path: { [operation.pathFields[0].name]: domain.id },
    idempotencyKey,
  });
  return true;
}
