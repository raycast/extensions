import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { CreatePostLaunchContext } from "../create-post";

/** launchCommand rejects when the user disabled Create Post, so the failure is shown instead of lost. */
export async function launchCreatePost(context?: CreatePostLaunchContext) {
  try {
    await launchCommand({ name: "create-post", type: LaunchType.UserInitiated, ...(context ? { context } : {}) });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Create Post" });
  }
}
