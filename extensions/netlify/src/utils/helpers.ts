import { Role } from './interfaces';
import { Toast, showToast } from '@raycast/api';
import { showFailureToast } from '@raycast/utils';
import { APP_URL } from './constants';
import { ApiErrorKind, describeApiError } from './errors';

const VALID_EMAIL = /^[^@]+@[^@]+\.[^@]+$/;

export function capitalize(s: string): string {
  return s[0].toUpperCase() + s.substr(1);
}

export function displayUrl(url: string) {
  return url.replace(/^https?:\/\//, '');
}

export function getDeployUrl(siteName: string, id: string) {
  return `${APP_URL}/sites/${siteName}/deploys/${id}`;
}

export function getEnvUrl(siteName: string, key: string) {
  return `${APP_URL}/sites/${siteName}/configuration/env#${key}`;
}

export function getDomainUrl(team: string, name: string) {
  return `${APP_URL}/teams/${team}/dns/${name}`;
}

const ERROR_TITLE: Record<ApiErrorKind, string> = {
  offline: 'Could not reach Netlify',
  unauthorized: 'Failed to authorize',
  forbidden: 'Not allowed',
  http: 'Netlify returned an error',
};

export function handleNetworkError(e: unknown): void {
  const { kind, message } = describeApiError(e);
  showFailureToast(message, { title: ERROR_TITLE[kind] });
}

export async function runWithToast(
  progressTitle: string,
  successTitle: string,
  request: () => Promise<unknown>,
  {
    message,
    successMessage = message,
  }: { message?: string; successMessage?: string } = {},
): Promise<boolean> {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: progressTitle,
    message,
  });
  try {
    await request();
    toast.style = Toast.Style.Success;
    toast.title = successTitle;
    toast.message = successMessage;
    return true;
  } catch (e) {
    handleNetworkError(e);
    return false;
  }
}

export function humanRole(role: Role): string {
  return role === 'Controller' ? 'Billing Admin' : role;
}

export const isValidEmail = (email?: string | null): boolean =>
  VALID_EMAIL.test(email || '');

export function snakeCaseToTitleCase(s: string): string {
  return s
    .split('_')
    .map((word) => capitalize(word))
    .join(' ');
}
