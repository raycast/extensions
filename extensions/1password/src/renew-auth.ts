import { execOp, getSignInStatus, hasFreshAuthSession, isWindows } from "./v8/utils";

// A background run shouldn't wait forever if 1Password is locked or a prompt is left unanswered.
const RENEW_TIMEOUT_MS = 30000;

export default async function renewAuth() {
  try {
    if (isWindows) {
      // If the CLI authorization is already gone (locked computer, sleep, long pause), calling `op`
      // here would make 1Password show its authorization prompt from the background. Let the next
      // command the user runs ask for it instead.
      if (!hasFreshAuthSession()) return;

      // On Windows the desktop-app integration has no `op signin` session, so `op whoami`
      // always fails and `getSignInStatus` would probe the app with `op account get` before
      // this could run the renewal as a second `op account get`. One call does both jobs.
      await execOp(["account", "get"], { timeout: RENEW_TIMEOUT_MS });
      return;
    }

    if (getSignInStatus()) {
      return await execOp(["account", "get"]);
    }
  } catch (error) {
    if (error instanceof Error) {
      console.log(error.message);
    }
  }
}
