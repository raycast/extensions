import { Tool } from "@raycast/api";
import { formatBytes, getDownloadSize, parseRepo } from "../lib/huggingface";
import { installModel, isLocalServer } from "../lib/osaurus";

type Input = {
  /** The Hugging Face repo id, e.g. "mlx-community/Qwen3-8B-4bit". Use search-models to find it. */
  repoId: string;
};

// Confirmation and download both use the parsed id, so a pasted link shows the repo it installs.
function repoOf(input: Input): string {
  if (!isLocalServer())
    throw new Error("Osaurus only accepts downloads from the Mac it runs on. Add the model in Osaurus on that Mac.");
  const repo = parseRepo(input.repoId);
  if (!repo) throw new Error(`"${input.repoId}" isn't a Hugging Face repo id like owner/name`);
  return repo;
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const repo = repoOf(input);
  const size = await getDownloadSize(repo).catch(() => undefined);
  return {
    message: "Download this model in Osaurus?",
    info: [{ name: "Model", value: repo }, ...(size ? [{ name: "Size", value: formatBytes(size) }] : [])],
  };
};

export default async function tool(input: Input) {
  const repo = repoOf(input);
  const result = await installModel(repo);
  return result === "installed"
    ? { repoId: repo, status: "already installed" }
    : {
        repoId: repo,
        status: "download started",
        note: "Osaurus downloads in the background and doesn't report progress. The model appears in list-models when it's done.",
      };
}
