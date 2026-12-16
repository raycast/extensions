import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  launchCommand,
  openCommandPreferences,
  LaunchType,
  Widget,
} from '@raycast/api';
import { certificatePackHealth } from '../insights-utils';
import type Service from '../service';
import { getSiteUrl } from '../utils';
import {
  collectSettled,
  listZoneContexts,
  parseZoneNames,
  useCloudflareWidgetData,
  widgetEmptyState,
} from '../widget-utils';

const DAY = 24 * 60 * 60 * 1000;
const FULL_RING_DAYS = 90;
const MAX_ZONES = 30;

const HEALTH_COLORS = {
  healthy: Color.Green,
  warning: Color.Orange,
  error: Color.Red,
} as const;

interface ZoneCertificate {
  zoneId: string;
  zoneName: string;
  url: string;
  health: keyof typeof HEALTH_COLORS;
  expiresOn?: string;
  issuer?: string;
}

const HEALTH_ORDER = { error: 0, warning: 1, healthy: 2 } as const;

async function loadCertificates(
  service: Service,
  zoneNames: string,
): Promise<ZoneCertificate[]> {
  const wanted = parseZoneNames(zoneNames);
  const contexts = (await listZoneContexts(service))
    .filter((context) => context.zone.status === 'active')
    .filter(
      (context) =>
        wanted.length === 0 || wanted.includes(context.zone.name.toLowerCase()),
    )
    .slice(0, MAX_ZONES);
  const certificates = await collectSettled(
    contexts,
    async (context): Promise<ZoneCertificate | undefined> => {
      const packs = await service.listCertificatePacks(context.zone.id);
      const states = packs
        // Backup certificates aren't served, so their expiry affects no visitor.
        .filter((pack) => pack.status !== 'backup_issued')
        .map((pack) => ({
          pack,
          ...certificatePackHealth(
            pack.status,
            pack.certificates,
            pack.validationErrors,
          ),
        }))
        .sort(
          (a, b) =>
            HEALTH_ORDER[a.health] - HEALTH_ORDER[b.health] ||
            new Date(a.earliestExpiresOn ?? 8.64e15).getTime() -
              new Date(b.earliestExpiresOn ?? 8.64e15).getTime(),
        );
      const worst = states[0];
      if (!worst) return undefined;
      return {
        zoneId: context.zone.id,
        zoneName: context.zone.name,
        url: `${getSiteUrl(context.accountId, context.zone.name)}/ssl-tls/edge-certificates`,
        health: worst.health,
        expiresOn: worst.earliestExpiresOn,
        issuer:
          worst.pack.certificates[0]?.issuer ?? worst.pack.certificateAuthority,
      };
    },
  );
  return certificates
    .filter((entry): entry is ZoneCertificate => entry !== undefined)
    .sort(
      (a, b) =>
        HEALTH_ORDER[a.health] - HEALTH_ORDER[b.health] ||
        new Date(a.expiresOn ?? 8.64e15).getTime() -
          new Date(b.expiresOn ?? 8.64e15).getTime(),
    )
    .slice(0, 12);
}

export default function CertificateExpiry() {
  const zoneNames =
    getPreferenceValues<Preferences.Widgets.CertificateExpiry>().zones?.trim() ??
    '';
  const state = useCloudflareWidgetData(loadCertificates, [zoneNames]);
  const configure = (
    <Action
      title="Choose Zones"
      icon={Icon.Gear}
      onAction={openCommandPreferences}
    />
  );
  const viewCertificates = (
    <Action
      title="View Ssl Certificates"
      icon={Icon.Lock}
      onAction={() =>
        launchCommand({
          name: 'view-ssl-certificates',
          type: LaunchType.UserInitiated,
        })
      }
    />
  );

  return (
    <Widget.Gauges
      isLoading={state.isLoading}
      actions={
        <ActionPanel>
          {state.recoveryAction}
          {viewCertificates}
          {configure}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        {...widgetEmptyState(state, {
          title: 'No certificates found',
          subtitle: zoneNames
            ? `No active zone matches ${zoneNames}`
            : 'Certificates of your active zones appear here',
        })}
      />
      {(state.value ?? []).map((certificate) => {
        const days = certificate.expiresOn
          ? Math.floor(
              (new Date(certificate.expiresOn).getTime() - Date.now()) / DAY,
            )
          : undefined;
        const value =
          days === undefined
            ? certificate.health === 'error'
              ? 'Error'
              : 'Active'
            : days < 0
              ? 'Expired'
              : `${days}d left`;
        const color = HEALTH_COLORS[certificate.health];
        return (
          <Widget.Gauges.Item
            key={certificate.zoneId}
            id={certificate.zoneId}
            // With an icon the ring shows the reading and the zone beside it,
            // and the lock says what is being counted down.
            icon={{ source: Icon.Lock, tintColor: color }}
            title={`SSL certificate of ${certificate.zoneName}`}
            value={value}
            subtitle={certificate.zoneName}
            fraction={
              days === undefined
                ? undefined
                : Math.max(0, Math.min(1, days / FULL_RING_DAYS))
            }
            color={color}
            tooltip={[
              certificate.expiresOn &&
                `Expires ${new Date(certificate.expiresOn).toLocaleDateString()}`,
              certificate.issuer,
            ]
              .filter(Boolean)
              .join(' · ')}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open on Cloudflare"
                  url={certificate.url}
                />
                {viewCertificates}
                {configure}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Gauges>
  );
}
