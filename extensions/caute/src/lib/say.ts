import { open, showToast, Toast } from "@raycast/api";
import { APP, CauteError } from "./http";

export const cardLink = (id: string) => `${APP}/c/${id}`;

export function openAction(id: string): Toast.ActionOptions {
  return { title: "Open in Caute", shortcut: { modifiers: ["cmd"], key: "o" }, onAction: () => open(cardLink(id)) };
}

export function inWords(error: unknown): string {
  return error instanceof CauteError ? error.message : "Something went wrong. Try again.";
}

export async function sayWhyNot(title: string, error: unknown) {
  await showToast({ style: Toast.Style.Failure, title, message: inWords(error) });
}
