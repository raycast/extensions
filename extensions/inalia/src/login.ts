import { showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { account } from "./api";
import { authorize, LoginRequired } from "./auth";

export default async function login() {
  const toast = await showToast(Toast.Style.Animated, "Connecting to Inalia…");
  try {
    const user = await account().catch(async (error) => {
      if (!(error instanceof LoginRequired)) throw error;
      await authorize();
      return account();
    });
    toast.style = Toast.Style.Success;
    toast.title = `Logged in as @${user.username}`;
    toast.message = "Run Search Talks to get started.";
  } catch (error) {
    await toast.hide();
    await showFailureToast(error, { title: "Could not log in to Inalia" });
  }
}
