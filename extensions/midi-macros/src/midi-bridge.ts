import { listDestinations as listDestinationsInSwift, send as sendInSwift } from "swift:../swift";
import { type Destination, parseDestinations } from "./core/destinations";
import { parseSendResults, type ScheduledMessage, type SendResult } from "./core/sending";

export async function listDestinations(): Promise<Destination[]> {
  return parseDestinations(await listDestinationsInSwift());
}

/** Sends a whole batch in one call. Resolves once the last message is out, with one result per message. */
export async function send(messages: ScheduledMessage[]): Promise<SendResult[]> {
  return parseSendResults(await sendInSwift(messages), messages.length);
}
