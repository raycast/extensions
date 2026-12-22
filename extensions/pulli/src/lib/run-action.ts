import { showErrorToast } from "./error-toast";

/// Runs one Pulli action, then asks the list to refresh. A failure shows as a
/// toast, and the list keeps what it had.
export async function runAction(perform: () => Promise<unknown>, onChanged: () => void): Promise<void> {
	try {
		await perform();
		// Optimistic refresh — Pulli mutates state before returning so the
		// next poll will see the new state, but kicking a refresh now
		// shaves the 2s polling latency off the user's feedback loop.
		onChanged();
	} catch (error) {
		await showErrorToast(error);
	}
}
