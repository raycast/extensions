import { usePromise } from "@raycast/utils";

export function useMailList<Args extends unknown[], Result>(
  load: (...args: Args) => Promise<Result>,
  args: Args,
  execute = true,
) {
  const { data, error, isLoading, revalidate } = usePromise(
    async (...inputs: Args) => ({ scope: JSON.stringify(inputs), value: await load(...inputs) }),
    args,
    { execute },
  );
  return {
    data: data?.scope === JSON.stringify(args) ? data.value : undefined,
    error: isLoading ? undefined : error,
    isLoading,
    revalidate,
  };
}
