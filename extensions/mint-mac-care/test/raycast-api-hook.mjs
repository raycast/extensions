// Resolves @raycast/api to `raycast-api-stub.mjs` in the test process that registers this hook (`module.register`),
// so `recent-store.ts` runs for real there. Every other specifier goes on as before.
export async function resolve(specifier, context, next) {
  if (specifier === "@raycast/api")
    return { url: new URL("./raycast-api-stub.mjs", import.meta.url).href, shortCircuit: true };
  return next(specifier, context);
}
