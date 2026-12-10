/**
 * Offline mock of `@raycast/utils` for the preview harness.
 *
 * The data hooks follow the real ones closely enough for rendering: `useCachedPromise`/`usePromise` run the function
 * on mount and whenever the arguments change, support the paginated form (a function returning
 * `(options) => Promise<{ data, hasMore, cursor }>`), `execute: false`, `initialData`, `onData`, `onError`,
 * `onWillExecute`, `mutate` and `revalidate`, and show the default failure toast when there is no `onError`.
 * There is no persistent cache: every preview is a first launch.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { showToast, Toast, Icon } from "@raycast/api";
import { state, track } from "../runtime/state";

// ------------------------------------------------------------------ helpers

const identities = new WeakMap<object, number>();
let identityCounter = 0;
/** A dependency key for hook arguments: plain data by value, anything else (clients, functions) by identity. */
const stableKey = (value: unknown): string => {
  if (value === null || typeof value !== "object") {
    return typeof value === "function" ? `fn#${identityOf(value)}` : (JSON.stringify(value) ?? "undefined");
  }
  if (Array.isArray(value)) return `[${value.map(stableKey).join(",")}]`;
  const proto = Object.getPrototypeOf(value);
  if (proto === Object.prototype || proto === null) {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${k}:${stableKey((value as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  if (value instanceof Date) return `date:${value.getTime()}`;
  return `obj#${identityOf(value)}`;
};
const identityOf = (value: object | ((...a: unknown[]) => unknown)) => {
  if (!identities.has(value)) identities.set(value, ++identityCounter);
  return identities.get(value);
};

const toError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)));

// ------------------------------------------------------------------ toasts

export const showFailureToast = async (
  error: unknown,
  options?: { title?: string; message?: string; primaryAction?: { title: string } },
) =>
  showToast({
    style: Toast.Style.Failure,
    title: options?.title ?? "Something went wrong",
    message: options?.message ?? toError(error).message,
    primaryAction: options?.primaryAction as Toast.ActionOptions | undefined,
  });

// ------------------------------------------------------------------ promise hooks

type Options = {
  execute?: boolean;
  initialData?: unknown;
  keepPreviousData?: boolean;
  onData?: (data: unknown, pagination?: unknown) => void;
  onError?: (error: Error) => void;
  onWillExecute?: (args: unknown[]) => void;
  failureToastOptions?: { title?: string; message?: string };
  abortable?: { current?: AbortController | null };
};

type PageResult = { data: unknown[]; hasMore?: boolean; cursor?: unknown };

const usePromiseCore = (fn: (...args: unknown[]) => unknown, args: unknown[] = [], options: Options = {}) => {
  const execute = options.execute !== false;
  const [snapshot, setSnapshot] = useState<{ isLoading: boolean; data: unknown; error?: Error }>({
    isLoading: execute,
    data: options.initialData,
  });
  const latest = useRef({ fn, args, options });
  latest.current = { fn, args, options };
  const callId = useRef(0);
  const page = useRef<{ page: number; cursor?: unknown; hasMore: boolean; items: unknown[] }>({
    page: 0,
    hasMore: false,
    items: [],
  });
  const [paginated, setPaginated] = useState(false);

  const run = useCallback(async (pageNumber = 0): Promise<unknown> => {
    const { fn: f, args: a, options: o } = latest.current;
    const id = ++callId.current;
    setSnapshot((s) => ({ ...s, isLoading: true }));
    o.onWillExecute?.(a);
    if (o.abortable) o.abortable.current = new AbortController();
    try {
      let result = f(...a);
      let isPaginated = false;
      if (typeof result === "function") {
        isPaginated = true;
        const items = page.current.items;
        result = (result as (p: unknown) => unknown)({
          page: pageNumber,
          cursor: pageNumber === 0 ? undefined : page.current.cursor,
          lastItem: pageNumber === 0 ? undefined : items[items.length - 1],
        });
      }
      const value = await track(Promise.resolve(result));
      if (id !== callId.current) return value;
      if (isPaginated) {
        const r = value as PageResult;
        const items = pageNumber === 0 ? r.data : [...page.current.items, ...r.data];
        page.current = { page: pageNumber, cursor: r.cursor, hasMore: !!r.hasMore, items };
        setPaginated(true);
        setSnapshot({ isLoading: false, data: items });
        o.onData?.(items, { page: pageNumber });
        return items;
      }
      setSnapshot({ isLoading: false, data: value });
      o.onData?.(value);
      return value;
    } catch (e) {
      if (id !== callId.current) return undefined;
      const error = toError(e);
      setSnapshot((s) => ({ isLoading: false, data: s.data, error }));
      if (o.onError) o.onError(error);
      else
        void showFailureToast(error, {
          title: o.failureToastOptions?.title ?? "Failed to fetch latest data",
          message: o.failureToastOptions?.message,
        });
      return undefined;
    }
  }, []);

  const argsKey = stableKey(args);
  useEffect(() => {
    if (!execute) {
      setSnapshot((s) => ({ ...s, isLoading: false }));
      return;
    }
    page.current = { page: 0, hasMore: false, items: [] };
    void run(0);
  }, [argsKey, execute, run]);

  const mutate = useCallback(
    async (
      asyncUpdate?: Promise<unknown>,
      mutateOptions?: { optimisticUpdate?: (data: unknown) => unknown; shouldRevalidateAfter?: boolean },
    ) => {
      if (mutateOptions?.optimisticUpdate) {
        setSnapshot((s) => ({ ...s, data: mutateOptions.optimisticUpdate!(s.data) }));
      }
      const result = asyncUpdate ? await track(asyncUpdate) : undefined;
      if (mutateOptions?.shouldRevalidateAfter !== false) await run(0);
      return result;
    },
    [run],
  );

  return {
    isLoading: snapshot.isLoading,
    data: snapshot.data,
    error: snapshot.error,
    revalidate: () => run(0),
    mutate,
    pagination: paginated
      ? {
          pageSize: 20,
          hasMore: page.current.hasMore,
          onLoadMore: () => void run(page.current.page + 1),
        }
      : undefined,
  };
};

export const usePromise = (fn: (...args: unknown[]) => unknown, args?: unknown[], options?: Options) =>
  usePromiseCore(fn, args, options);

export const useCachedPromise = (fn: (...args: unknown[]) => unknown, args?: unknown[], options?: Options) =>
  usePromiseCore(fn, args, options);

type FetchOptions = RequestInit &
  Options & {
    parseResponse?: (response: Response) => Promise<unknown>;
    mapResult?: (result: unknown) => { data: unknown; hasMore?: boolean; cursor?: unknown };
  };

const defaultParse = async (response: Response) => {
  if (!response.ok) throw new Error(response.statusText || `HTTP ${response.status}`);
  const type = response.headers.get("content-type") ?? "";
  return type.includes("json") ? response.json() : response.text();
};

export const useFetch = (
  url: string | ((options: { page: number; cursor?: unknown }) => string),
  options: FetchOptions = {},
) => {
  const {
    parseResponse = defaultParse,
    mapResult,
    execute,
    initialData,
    keepPreviousData,
    onData,
    onError,
    onWillExecute,
    failureToastOptions,
    ...init
  } = options;
  const hookOptions = { execute, initialData, keepPreviousData, onData, onError, onWillExecute, failureToastOptions };
  const fn =
    typeof url === "function"
      ? (key: string) => async (p: { page: number; cursor?: unknown }) => {
          void key;
          const parsed = await parseResponse(await fetch(url(p), init));
          return mapResult ? mapResult(parsed) : (parsed as PageResult);
        }
      : async (u: string) => {
          const parsed = await parseResponse(await fetch(u, init));
          return mapResult ? mapResult(parsed).data : parsed;
        };
  const key = typeof url === "function" ? stableKey(init) : url;
  return usePromiseCore(fn as (...args: unknown[]) => unknown, [key], hookOptions);
};

export const useCachedState = <T,>(_key: string, initialState?: T) => useState<T | undefined>(initialState);

export const useLocalStorage = <T,>(key: string, initialValue?: T) => {
  const [value, setValueState] = useState<T | undefined>(initialValue);
  const [isLoading, setIsLoading] = useState(true);
  useEffect(() => {
    const stored = state().localStorage.get(key);
    if (stored !== undefined) setValueState(JSON.parse(String(stored)) as T);
    setIsLoading(false);
  }, [key]);
  return {
    value,
    isLoading,
    setValue: async (v: T) => {
      state().localStorage.set(key, JSON.stringify(v));
      setValueState(v);
    },
    removeValue: async () => {
      state().localStorage.delete(key);
      setValueState(undefined);
    },
  };
};

export const useFrecencySorting = <T,>(data: T[] | undefined) => ({
  data: data ?? [],
  visitItem: async () => undefined,
  resetRanking: async () => undefined,
});

export const useForm = <T extends Record<string, unknown>>(props: {
  onSubmit: (values: T) => void | boolean | Promise<void | boolean>;
  initialValues?: Partial<T>;
}) => {
  const [values, setValues] = useState<Partial<T>>(props.initialValues ?? {});
  const itemProps = new Proxy({} as Record<string, unknown>, {
    get: (_t, id: string) => ({
      id,
      value: values[id],
      onChange: (v: unknown) => setValues((s) => ({ ...s, [id]: v })),
      error: undefined,
      onBlur: () => undefined,
    }),
  });
  return {
    handleSubmit: (v: T) => props.onSubmit(v),
    itemProps,
    values,
    setValue: (id: keyof T, v: unknown) => setValues((s) => ({ ...s, [id]: v })),
    setValidationError: () => undefined,
    reset: () => setValues(props.initialValues ?? {}),
    focus: () => undefined,
  };
};

export const FormValidation = { Required: "required" };

const idle = () => ({
  isLoading: false,
  data: undefined,
  error: undefined,
  revalidate: () => undefined,
  mutate: async () => undefined,
});
export const useExec = idle;
export const useSQL = idle;
export const useAI = idle;
export const useStreamJSON = idle;

export const runAppleScript = async (script: string) => {
  state().logs.push(`runAppleScript(${script.length} chars)`);
  return "";
};
export const runPowerShellScript = async (script: string) => {
  state().logs.push(`runPowerShellScript(${script.length} chars)`);
  return "";
};
export const executeSQL = async () => [];

const svgDataUri = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

export const getAvatarIcon = (name: string, options?: { background?: string }) => {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  const bg = options?.background ?? "#635BFF";
  return svgDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="32" fill="${bg}"/><text x="32" y="40" font-family="-apple-system,Inter,sans-serif" font-size="24" fill="#fff" text-anchor="middle">${initials}</text></svg>`,
  );
};
export const getFavicon = () => Icon.Globe;
export const getProgressIcon = (progress: number, color = "#FF6363") => {
  const r = 10;
  const c = 2 * Math.PI * r;
  return svgDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="${r}" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="3"/><circle cx="12" cy="12" r="${r}" fill="none" stroke="${color}" stroke-width="3" stroke-dasharray="${c * progress} ${c}" transform="rotate(-90 12 12)"/></svg>`,
  );
};

export const withCache = <F,>(fn: F) => fn;
export const withAccessToken =
  () =>
  <V,>(component: V) =>
    component;
export const getAccessToken = () => ({ token: "preview-token", type: "oauth" });
export class OAuthService {
  authorize = async () => "preview-token";
}
export const DeeplinkType = { Extension: "extension", ScriptCommand: "script-command" };
export const createDeeplink = (options: { command?: string; extensionName?: string }) =>
  `raycast://extensions/pradeepb28/stripe/${options.command ?? ""}`;
export const createExtensionDeeplink = createDeeplink;
export const createScriptCommandDeeplink = () => "raycast://script-commands/preview";

export type PreviewChildren = ReactNode;
