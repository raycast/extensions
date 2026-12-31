import {
  Action,
  environment,
  Icon,
  openExtensionPreferences,
  Widget,
} from '@raycast/api';
import { useCachedPromise } from '@raycast/utils';
import type { ReactElement } from 'react';
import { isAxiosError } from 'axios';
import {
  cloudflare,
  getStoredCloudflareService,
  reconnectCloudflare,
  usesPersonalAccessToken,
} from './oauth';
import type Service from './service';
import type { Zone, ZoneAnalytics } from './service';

export interface ZoneContext {
  accountId: string;
  accountName: string;
  zone: Zone;
}

class SignedOutError extends Error {}

/**
 * Loads widget data with stored credentials only. Automatic widget refreshes
 * can't start the sign-in flow, so a signed-out widget renders an empty state
 * with a Sign In action instead. `recoveryAction` is the action that gets a
 * failed card working again: sign in, reconnect, or retry.
 */
export function useCloudflareWidgetData<T, A extends unknown[]>(
  load: (service: Service, ...args: A) => Promise<T>,
  args: A,
) {
  const { data, error, isLoading, revalidate } = useCachedPromise(
    // The widget's name is part of the cache key: the cache is shared by the
    // whole extension, and widgets without arguments would otherwise collide.
    async (_widget: string, ...loadArgs: A): Promise<T> => {
      const service = await getStoredCloudflareService();
      // Thrown rather than returned, as a cached signed-out result would hide
      // the errors of later refreshes.
      if (!service) throw new SignedOutError('Not signed in to Cloudflare');
      return load(service, ...loadArgs);
    },
    [environment.entryPointName, ...args] as [string, ...A],
    { keepPreviousData: true, onError: () => undefined },
  );
  const isSignedOut =
    error instanceof SignedOutError ||
    (isAxiosError(error) && error.response?.status === 401);

  const isForbidden = isAxiosError(error) && error.response?.status === 403;

  let recoveryAction: ReactElement | undefined;
  if (isSignedOut) {
    recoveryAction = (
      <Action
        title="Sign in to Cloudflare"
        icon={Icon.Key}
        onAction={async () => {
          await cloudflare.authorize();
          revalidate();
        }}
      />
    );
  } else if (isForbidden && usesPersonalAccessToken) {
    recoveryAction = (
      <Action
        title="Open Extension Preferences"
        icon={Icon.Key}
        onAction={openExtensionPreferences}
      />
    );
  } else if (isForbidden) {
    recoveryAction = (
      <Action
        title="Reconnect Cloudflare"
        icon={Icon.Key}
        onAction={async () => {
          await reconnectCloudflare();
          revalidate();
        }}
      />
    );
  } else if (error) {
    recoveryAction = (
      <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
    );
  }

  return {
    value: isSignedOut ? undefined : data,
    error,
    isLoading,
    isSignedOut,
    recoveryAction,
  };
}

export function widgetEmptyState(
  state: { isSignedOut: boolean; error?: Error },
  empty: Widget.EmptyState.Props,
): Widget.EmptyState.Props {
  if (state.isSignedOut) {
    return {
      title: 'Not signed in',
      subtitle: 'Sign in to Cloudflare to see live data',
    };
  }
  if (state.error) {
    const status = isAxiosError(state.error)
      ? state.error.response?.status
      : undefined;
    return {
      title: "Couldn't load data",
      subtitle:
        status === 403
          ? usesPersonalAccessToken
            ? 'Your API token lacks the required permission'
            : 'Reconnect Cloudflare to grant the required permission'
          : status
            ? `Cloudflare request failed (${status})`
            : 'Check your connection and try again',
    };
  }
  return empty;
}

export async function listZoneContexts(
  service: Service,
): Promise<ZoneContext[]> {
  const accounts = await service.listAccounts();
  const groups = await Promise.all(
    accounts.map(async (account) =>
      (await service.listZones(account)).map((zone) => ({
        accountId: account.id,
        accountName: account.name,
        zone,
      })),
    ),
  );
  return groups.flat();
}

const RELATIVE_UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['day', 24 * 60 * 60 * 1000],
  ['hour', 60 * 60 * 1000],
  ['minute', 60 * 1000],
];

export function formatRelativeTime(date: Date, now = Date.now()): string {
  const diff = date.getTime() - now;
  const formatter = new Intl.RelativeTimeFormat('en', {
    numeric: 'auto',
    style: 'narrow',
  });
  for (const [unit, ms] of RELATIVE_UNITS) {
    if (Math.abs(diff) >= ms) {
      return formatter.format(Math.round(diff / ms), unit);
    }
  }
  return 'now';
}

export function formatCompactNumber(value: number): string {
  return new Intl.NumberFormat('en', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

/**
 * Runs a request per item and keeps the ones that succeed, so a single zone
 * the credentials can't read doesn't blank the whole widget. Rethrows the
 * first failure only when every request failed.
 */
export async function collectSettled<T, R>(
  items: T[],
  run: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = await Promise.allSettled(items.map(run));
  const values = results
    .filter(
      (result): result is PromiseFulfilledResult<Awaited<R>> =>
        result.status === 'fulfilled',
    )
    .map((result) => result.value);
  const failure = results.find((result) => result.status === 'rejected');
  if (values.length === 0 && failure) throw failure.reason;
  return values;
}

export function parseZoneNames(value: string): string[] {
  return value
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
}

const DAY = 24 * 60 * 60 * 1000;
const MAX_ANALYTICS_ZONES = 20;

export interface ZoneDayAnalytics {
  context: ZoneContext;
  analytics: ZoneAnalytics;
}

/** Analytics of the last 24 hours for each active zone that can be read. */
export async function loadZoneDayAnalytics(
  service: Service,
  zoneNames: string[] = [],
): Promise<ZoneDayAnalytics[]> {
  const until = new Date();
  const since = new Date(until.getTime() - DAY);
  const contexts = (await listZoneContexts(service))
    .filter((context) => context.zone.status === 'active')
    .filter(
      (context) =>
        zoneNames.length === 0 ||
        zoneNames.includes(context.zone.name.toLowerCase()),
    )
    .slice(0, MAX_ANALYTICS_ZONES);
  return collectSettled(contexts, async (context) => ({
    context,
    analytics: await service.getZoneAnalytics(context.zone.id, since, until),
  }));
}
