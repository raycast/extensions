import { HttpError, listModels, showModel } from "../lib/osaurus";

// Every installed model with what Osaurus reports about it. Models load on first use and Osaurus
// unloads them itself, so there is no load or eject to offer.
export default async function tool() {
  const models = await listModels();
  return Promise.all(
    models.map(async (m) => {
      const info = await showModel(m.id).catch((error) => {
        // /api/show answers 404 for models it can't chat with, such as the built-in embedding model.
        if (error instanceof HttpError && error.status === 404) return undefined;
        throw error;
      });
      return {
        id: m.id,
        family: m.family || undefined,
        parameters: m.parameterSize || undefined,
        quantization: m.quantization || undefined,
        canChat: info?.capabilities.includes("completion") ?? false,
        capabilities: info?.capabilities ?? [],
        contextWindow: info?.contextLength,
      };
    }),
  );
}
