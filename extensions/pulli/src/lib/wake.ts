import { open, showToast, Toast } from "@raycast/api";
import { delay } from "es-toolkit/promise";
import { getWakeURL } from "./flavor";
import { notListening } from "./pulli-error";
import { isListening } from "./v1";

const WAKE_CHECK_MS = 250;
/// 20 seconds, enough for a cold launch.
const WAKE_CHECKS = 80;

/// For a command with no screen to put an Open Pulli action on: opens Pulli
/// when it isn't listening, and waits for its socket. Pulli serves it only
/// with CLI & local integrations on and a Pro license, so a socket that never
/// appears means one of those is missing. The wait can last the full 20 seconds,
/// so it says what it is doing first.
export async function wakePulli(): Promise<void> {
	if (await isListening()) return;
	await showToast({ style: Toast.Style.Animated, title: "Opening Pulli…" });
	await open(getWakeURL());
	for (let check = 0; check < WAKE_CHECKS; check++) {
		await delay(WAKE_CHECK_MS);
		if (await isListening()) return;
	}
	throw notListening();
}
