import { PulliError } from "./pulli-error";
import { match } from "ts-pattern";

/// A Pulli failure in plain language the AI model can relay.
export function toolMessage(error: PulliError): string {
	return match(error.code)
		.with("timeout", () => {
			return "Pulli took too long to respond. Try again.";
		})
		.with("transport", () => {
			return "Couldn't reach Pulli. Try again.";
		})
		.otherwise(() => {
			return error.message;
		});
}

export async function withToolGuard<T>(perform: () => Promise<T>): Promise<T> {
	try {
		return await perform();
	} catch (error) {
		if (error instanceof PulliError) throw new Error(toolMessage(error));
		throw error;
	}
}
