import type { AxiosError } from 'axios';

export type ApiErrorKind = 'unauthorized' | 'forbidden' | 'http' | 'offline';

export function describeApiError(e: unknown): {
  kind: ApiErrorKind;
  message: string;
} {
  const { message, response } = e as Partial<AxiosError<{ message?: string }>>;
  const status = response?.status;
  const netlifyMessage = response?.data?.message;
  if (!status) {
    return { kind: 'offline', message: message || 'Could not reach Netlify' };
  }
  if (status === 401) {
    return {
      kind: 'unauthorized',
      message: 'Check your API token in the extension settings.',
    };
  }
  if (status === 403) {
    return {
      kind: 'forbidden',
      message:
        netlifyMessage || "Your Netlify token doesn't have access to this.",
    };
  }
  return {
    kind: 'http',
    message: netlifyMessage || `Netlify returned error ${status}`,
  };
}
