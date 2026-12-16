export function useCachedPromise<T>(
  fn: (...args: unknown[]) => Promise<T>,
  args: unknown[] = [],
  options: Record<string, unknown> = {},
) {
  void fn;
  void args;
  void options;
  return {
    data: undefined as T | undefined,
    error: undefined as Error | undefined,
    isLoading: false,
    revalidate: () => {},
    mutate: async () => undefined,
  };
}

export async function showFailureToast(
  error: unknown,
  options: { title?: string; message?: string } = {},
) {
  return {
    style: "Failure",
    title: options.title || "Error",
    message:
      options.message ||
      (error instanceof Error ? error.message : String(error)),
  };
}
