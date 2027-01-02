export async function resolve(specifier, context, nextResolve) {
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && !hasKnownExtension(specifier)) {
    try {
      return await nextResolve(`${specifier}.ts`, context);
    } catch {
      return nextResolve(specifier, context);
    }
  }
  return nextResolve(specifier, context);
}

function hasKnownExtension(specifier) {
  return /\.(ts|tsx|js|mjs|cjs|json)$/.test(specifier);
}
