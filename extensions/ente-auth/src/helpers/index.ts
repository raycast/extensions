import { generateTotpCodes } from "./totp";
import { JsonFormat, Secret } from "./types";

export const mapSecretsToJsonFormat = (items: Secret[], timestamp = Date.now()): JsonFormat[] =>
	items.flatMap((item) => {
		try {
			const { algorithm, digits, currentTotp, currentTotpTimeRemaining, nextTotp, period } =
				generateTotpCodes(item, timestamp);
			return [
				{
					id: item.id,
					username: item.username,
					service_name: item.issuer.replace(/\+/g, " "),
					algorithm,
					digits,
					period: String(period),
					tags: item.tags,
					notes: item.notes,
					current_totp: currentTotp,
					current_totp_time_remaining: currentTotpTimeRemaining,
					next_totp: nextTotp,
				},
			];
		} catch {
			console.error("A TOTP entry could not be read. Check its settings in Ente Auth and the device clock.");
			return [];
		}
	});
