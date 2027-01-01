/**
 * `buzz://` link building, matching what the Buzz app's parser accepts
 * (`src/features/navigation/buzz-links.ts` in block/buzz-app), so a link built
 * here behaves exactly like one copied from the app.
 *
 * Message format: buzz://message?channel=<uuid>&id=<eventId>
 *
 * The optional `thread` param that format also allows is deliberately omitted:
 * our Message carries no thread reference, and the app finds the thread itself.
 */

const SCHEME = "buzz:";
const HOST = "message";

export function buildMessageLink(channelId: string, messageId: string): string {
  if (!channelId) {
    throw new Error("buildMessageLink: channelId is required");
  }
  if (!messageId) {
    throw new Error("buildMessageLink: messageId is required");
  }
  const params = new URLSearchParams();
  params.set("channel", channelId);
  params.set("id", messageId);
  return `${SCHEME}//${HOST}?${params.toString()}`;
}

/**
 * `buzz://channel/<id>`, the link Buzz's own "Copy link" on a channel builds.
 *
 * Both current desktop apps open it: Buzz 1.x and the last 0.x release
 * (0.5.30). Older 0.x builds had no channel link, so this used to be a message
 * link to an id that could not exist, which they opened at the channel. Buzz
 * 1.x reports that as a message it failed to open, so do not bring it back.
 */
export function buildChannelLink(channelId: string): string {
  if (!channelId) {
    throw new Error("buildChannelLink: channelId is required");
  }
  return `${SCHEME}//channel/${encodeURIComponent(channelId)}`;
}
