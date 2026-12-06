import { open, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { ConflictError, ShipmailError } from "shipmail";

import {
  ADD_PERMISSION_MESSAGE,
  ADD_PERMISSION_TITLE,
  connectionsUrl,
  isPermissionError,
  permissionNeededTitle,
  type PermissionId,
} from "./permission";

import { failureMessage } from "./failure-message";
import type { Organization, Session } from "./session";

export class OrganizationRequiredError extends Error {
  constructor(readonly organizations: readonly Organization[]) {
    super("This connection covers several organizations. Choose the one to use.");
  }
}

export type PermissionNeed = { readonly permission: PermissionId; readonly session: Session };

export function errorMessage(error: unknown): string {
  if (error instanceof ShipmailError && error.retryAfter !== undefined) {
    return `Shipmail asked to wait. Try again in ${error.retryAfter} s.`;
  }
  if (error instanceof ConflictError) return "It changed in Shipmail meanwhile. Refresh and try again.";
  return failureMessage(error);
}

export async function showPermissionFailure(need: PermissionNeed, title?: string): Promise<void> {
  const url = connectionsUrl(need.session.organization.id);
  const needed = permissionNeededTitle(need.permission);
  await showToast({
    style: Toast.Style.Failure,
    title: title ?? needed,
    message: title ? `${needed}. ${ADD_PERMISSION_MESSAGE}` : ADD_PERMISSION_MESSAGE,
    primaryAction: { title: ADD_PERMISSION_TITLE, onAction: () => open(url) },
  });
}

export async function showFailure(title: string, error: unknown, need?: PermissionNeed): Promise<void> {
  if (need && isPermissionError(error)) {
    await showPermissionFailure(need);
    return;
  }
  await showToast({ style: Toast.Style.Failure, title, message: errorMessage(error) });
}

// A HUD offers no action, so a no-view command names the permission and stops there.
export async function showFailureHUD(title: string, error: unknown, permission?: PermissionId): Promise<void> {
  if (error instanceof OrganizationRequiredError) {
    await showHUD("Open the Inbox command to choose an organization first");
    return;
  }
  if (permission && isPermissionError(error)) {
    await showHUD(permissionNeededTitle(permission));
    return;
  }
  await showHUD(`${title}: ${errorMessage(error)}`);
}

// usePromise's onError, which replaces @raycast/utils' "Failed to fetch latest data" toast. A
// permission error gets the permission toast when `need` is given; without it, the list's empty
// view shows it, so it gets no toast.
export function fetchFailure(retry: () => void, need?: PermissionNeed): (error: Error) => void {
  return (error) => {
    if (isPermissionError(error)) {
      if (need) void showPermissionFailure(need);
      return;
    }
    void showFailureToast(error, {
      title: "Failed to fetch latest data",
      primaryAction: {
        title: "Retry",
        onAction: (toast) => {
          void toast.hide();
          retry();
        },
      },
    });
  };
}
