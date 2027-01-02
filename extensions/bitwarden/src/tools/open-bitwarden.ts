import { launchCommand, LaunchType, Tool } from "@raycast/api";

type Input = {
  /** Open a local view. Users search and enter all credentials there. */
  action: "search" | "create-login" | "authenticator" | "password" | "passphrase";
  /** Optional password length (16–128 characters) or passphrase length (5–20 words). */
  length?: number;
};

function destination({ action, length }: Input) {
  switch (action) {
    case "search":
    case "create-login":
    case "authenticator":
      return {
        name: action,
        title: { search: "Search Vault", "create-login": "Create Login", authenticator: "Authenticator" }[action],
      };
    case "password":
    case "passphrase": {
      const words = action === "passphrase";
      const size = length ?? (words ? 6 : 24);
      const [min, max] = words ? ([5, 20] as const) : ([16, 128] as const);
      if (!Number.isInteger(size) || size < min || size > max)
        throw new Error(`Choose a length between ${min} and ${max}.`);
      return {
        name: "generate-password",
        title: words ? `Generate a ${size}-word passphrase` : `Generate a ${size}-character password`,
        context: { generator: action, size },
      };
    }
    default:
      throw new Error("Unsupported Bitwarden action.");
  }
}

export const confirmation: Tool.Confirmation<Input> = (input) =>
  Promise.resolve({
    message: `Open Bitwarden locally? (${destination(input).title})`,
  });

/** Open a Bitwarden view locally. Never request or return credentials or vault entries. */
export default async function openBitwarden(input: Input) {
  const { name, context } = destination(input);
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
    return "Opened Bitwarden. Continue in the local view.";
  } catch {
    return "Could not open Bitwarden. Open the command directly in Raycast.";
  }
}
