import { formatBytes, getDownloadSize, searchModels } from "../lib/huggingface";

type Input = {
  /**
   * Words to search MLX models on Hugging Face for, e.g. "qwen 8b 4bit". Leave empty to get the
   * most downloaded MLX models.
   */
  query?: string;
};

const LIMIT = 10;

export default async function tool(input: Input) {
  // Models send "" for an optional string; that means no query.
  const query = input.query?.trim() ?? "";
  const models = (await searchModels(query)).slice(0, LIMIT);
  return Promise.all(
    models.map(async (m) => {
      const size = await getDownloadSize(m.id).catch(() => undefined);
      return {
        repoId: m.id,
        task: m.pipeline_tag,
        size: size ? formatBytes(size) : undefined,
        downloads: m.downloads,
        likes: m.likes,
      };
    }),
  );
}
