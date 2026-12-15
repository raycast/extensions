import { ShipmailError } from "shipmail";

import { ORIGIN } from "./config";

const PERMISSIONS = {
  mail_read: { label: "Read mail", action: "read your mail" },
  mail_organize: { label: "Organize mail", action: "organize your mail" },
  send_mail: { label: "Send mail", action: "send email" },
  compose_drafts: { label: "Compose drafts", action: "save drafts" },
  calendar_read: { label: "Read calendar", action: "read your calendar" },
  booking_pages: { label: "Booking pages", action: "read your booking pages" },
} as const;

export type PermissionId = keyof typeof PERMISSIONS;

export const ADD_PERMISSION_TITLE = "Add Permission in Shipmail";
export const ADD_PERMISSION_MESSAGE = "Add it to this connection in Shipmail, then try again.";

export function isPermissionError(error: unknown): error is ShipmailError {
  return error instanceof ShipmailError && error.status === 403 && error.code === "insufficient_scope";
}

export function permissionNeededTitle(id: PermissionId): string {
  return `${PERMISSIONS[id].label} permission needed`;
}

export function permissionEmptyView(id: PermissionId): { readonly title: string; readonly description: string } {
  const { label, action } = PERMISSIONS[id];
  return {
    title: permissionNeededTitle(id),
    description: `Shipmail for Raycast can't ${action} yet. Add the ${label} permission to this connection in Shipmail, then try again.`,
  };
}

export function connectionsUrl(organizationId: string): string {
  return `${ORIGIN}/open?${new URLSearchParams({ org: organizationId, to: "/developer/connections" }).toString()}`;
}
