import { Color, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { joinCall, joinRoom, startCall } from "./tuple";
import { Contact, ContactCallAction } from "./types";

export async function startCallWithFeedback(target: string, label: string) {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Calling ${label}…` });
  try {
    await startCall(target);
    toast.style = Toast.Style.Success;
    toast.title = `Calling ${label}`;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could Not Start Call";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}

/** Join the call `email` is on; `name` labels it in the toast. */
export async function joinCallWithFeedback(email: string, name: string) {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Joining ${name}'s call…` });
  try {
    if (!(await joinCall(email))) {
      await toast.hide();
      return;
    }
    toast.style = Toast.Style.Success;
    toast.title = `Joined ${name}'s call`;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could Not Join Call";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}

export async function joinRoomWithFeedback(slug: string, label: string) {
  try {
    if (!(await joinRoom(slug))) return;
    await showHUD(`Joining ${label}`);
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Join Room" });
  }
}

/** A contact is "present" when online or busy; the CLI reports `busy` for people in a call or room. */
function isPresent(contact: Contact): boolean {
  return contact.status === "online" || contact.status === "busy";
}

export function presenceTag(contact: Contact, callAction: ContactCallAction): { value: string; color: Color } {
  switch (contact.status) {
    case "online":
      return contact.idle ? { value: "Idle", color: Color.SecondaryText } : { value: "Online", color: Color.Green };
    case "busy":
      return callAction === "join"
        ? { value: "In a Call", color: Color.Orange }
        : { value: "Call Full", color: Color.SecondaryText };
    default:
      return { value: "Offline", color: Color.SecondaryText };
  }
}

export function byName(a: Contact, b: Contact): number {
  return a.full_name.localeCompare(b.full_name);
}

/** Present contacts first, then alphabetical — used to order within the Favorites section. */
export function byPresenceThenName(a: Contact, b: Contact): number {
  const aPresent = isPresent(a);
  const bPresent = isPresent(b);
  if (aPresent !== bPresent) {
    return aPresent ? -1 : 1;
  }
  return byName(a, b);
}
