import { markStoryAsRead } from "../utils/feed-data";

type Input = {
  /**
   * The GUID or unique identifier of the story to mark as read.
   */
  storyGuid: string;
};

/**
 * Mark an RSS story as read.
 * Updates the read status of a specific story.
 */
export default async function (input: Input) {
  const { storyGuid } = input;
  const lastRead = await markStoryAsRead(storyGuid);

  return {
    storyGuid,
    lastRead: new Date(lastRead).toISOString(),
  };
}
