import {
  ActionPanel,
  Action,
  List,
  showToast,
  Toast,
  Icon,
  Color,
  Detail,
  useNavigation,
  Form,
  Keyboard,
} from "@raycast/api";
import { useState, useEffect } from "react";
import {
  listCloudSqlInstances,
  listCloudSqlDatabases,
  listCloudSqlUsers,
  listCloudSqlBackupRuns,
  createCloudSqlBackupRun,
  SQLADMIN_MAX_PAGES,
  CloudSqlInstance,
  CloudSqlDatabase,
  CloudSqlUser,
  CloudSqlBackupRun,
} from "../../utils/gcpApi";
import { ServiceViewBar } from "../../utils/ServiceViewBar";
import { CacheManager } from "../../utils/CacheManager";
import { initializeQuickLink } from "../../utils/QuickLinks";
import { ApiErrorView } from "../../components/ApiErrorView";
import { CloudShellAction } from "../../components/CloudShellAction";
import { friendlyErrorMessage } from "../../utils/errorMessages";
import { useStreamerMode } from "../../utils/useStreamerMode";
import { maskIPIfEnabled, maskEmailIfEnabled, maskSecretIfEnabled } from "../../utils/maskSensitiveData";

const MAINTENANCE_DAYS = ["Any", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

interface StatusInfo {
  icon: Icon;
  color: Color;
  text: string;
}

/**
 * "stopped" is deliberately narrower than "not running": only a stopped instance can be
 * started again with an activation-policy change, so only it should be offered that.
 * A creating, failed or under-maintenance instance is transitional — it also cannot serve
 * database and user listings, but telling someone to start it would be wrong.
 *
 * Note a stopped instance still reports state RUNNABLE; the stop is expressed as
 * settings.activationPolicy NEVER, which is what gcloud's own STATUS column reflects.
 */
type InstanceAvailability = "running" | "stopped" | "transitional";

function getInstanceAvailability(instance: CloudSqlInstance): InstanceAvailability {
  if (instance.settings?.activationPolicy === "NEVER" || instance.state === "STOPPED") return "stopped";
  if (instance.state === undefined || instance.state === "RUNNABLE") return "running";
  return "transitional";
}

function getInstanceStatus(instance: CloudSqlInstance): StatusInfo {
  if (instance.state === "RUNNABLE" && instance.settings?.activationPolicy === "NEVER") {
    return { icon: Icon.Stop, color: Color.SecondaryText, text: "Stopped" };
  }

  switch (instance.state) {
    case "RUNNABLE":
      return { icon: Icon.CheckCircle, color: Color.Green, text: "Running" };
    case "STOPPED":
      return { icon: Icon.Stop, color: Color.SecondaryText, text: "Stopped" };
    case "PENDING_CREATE":
      return { icon: Icon.Clock, color: Color.Yellow, text: "Creating" };
    case "PENDING_DELETE":
      return { icon: Icon.Clock, color: Color.Yellow, text: "Deleting" };
    case "MAINTENANCE":
      return { icon: Icon.Clock, color: Color.Yellow, text: "Maintenance" };
    case "FAILED":
      return { icon: Icon.XMarkCircle, color: Color.Red, text: "Failed" };
    case "SUSPENDED":
      return { icon: Icon.XMarkCircle, color: Color.Red, text: "Suspended" };
    default:
      return { icon: Icon.Circle, color: Color.SecondaryText, text: instance.state || "Unknown" };
  }
}

/**
 * Turns MYSQL_5_7 / POSTGRES_18 / SQLSERVER_2019_STANDARD into "MySQL 5.7", "PostgreSQL 18",
 * "SQL Server 2019 Standard". Falls back to the raw value for engines we do not know about.
 */
function formatDatabaseVersion(version?: string): string {
  if (!version) return "Unknown";

  const engines: Array<[string, string]> = [
    ["POSTGRES_", "PostgreSQL "],
    ["MYSQL_", "MySQL "],
    ["SQLSERVER_", "SQL Server "],
  ];

  for (const [prefix, label] of engines) {
    if (version.startsWith(prefix)) {
      // Version numbers are underscore-separated (MYSQL_5_7 -> 5.7); anything after the
      // leading numeric run is an edition name (SQLSERVER_2019_STANDARD -> 2019 Standard).
      const parts = version.slice(prefix.length).split("_");
      const versionEnd = parts.findIndex((part) => !/^\d+$/.test(part));
      const numericParts = versionEnd === -1 ? parts : parts.slice(0, versionEnd);
      const edition =
        versionEnd === -1
          ? ""
          : parts
              .slice(versionEnd)
              .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
              .join(" ");
      return `${label}${numericParts.join(".")}${edition ? ` ${edition}` : ""}`;
    }
  }

  return version;
}

function getPrimaryIp(instance: CloudSqlInstance): string | undefined {
  return instance.ipAddresses?.find((ip) => ip.type === "PRIMARY")?.ipAddress;
}

function formatTimestamp(value?: string): string {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

interface InstanceSectionProps {
  instance: CloudSqlInstance;
  projectId: string;
  gcloudPath: string;
  /** Omitted when already on the detail view, which has nowhere further to go. */
  onViewDetails?: () => void;
}

function recordRecentCloudSqlInstance(instance: CloudSqlInstance, projectId: string) {
  CacheManager.saveRecentResource({
    id: instance.name,
    type: "cloudsql",
    name: instance.name,
    projectId,
    accessedAt: Date.now(),
    consoleUrl: `https://console.cloud.google.com/sql/instances/${instance.name}/overview?project=${projectId}`,
  });
}

/** Shared by the instance list and the instance detail view so both offer the same actions. */
function InstanceNavigationSection({ instance, projectId, gcloudPath, onViewDetails }: InstanceSectionProps) {
  const { push } = useNavigation();

  return (
    <ActionPanel.Section title="Instance">
      {onViewDetails && <Action title="View Details" icon={Icon.Eye} onAction={onViewDetails} />}
      <Action
        title="View Databases"
        icon={Icon.List}
        shortcut={{ macOS: { modifiers: ["cmd"], key: "d" }, Windows: { modifiers: ["ctrl"], key: "d" } }}
        onAction={() => {
          recordRecentCloudSqlInstance(instance, projectId);
          push(<DatabasesView projectId={projectId} gcloudPath={gcloudPath} instance={instance} />);
        }}
      />
      <Action
        title="View Users"
        icon={Icon.Person}
        shortcut={{ macOS: { modifiers: ["cmd"], key: "u" }, Windows: { modifiers: ["ctrl"], key: "u" } }}
        onAction={() => {
          recordRecentCloudSqlInstance(instance, projectId);
          push(<UsersView projectId={projectId} gcloudPath={gcloudPath} instance={instance} />);
        }}
      />
      <Action
        title="View Backups"
        icon={Icon.Clock}
        shortcut={{ macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } }}
        onAction={() => {
          recordRecentCloudSqlInstance(instance, projectId);
          push(<BackupsView projectId={projectId} gcloudPath={gcloudPath} instanceName={instance.name} />);
        }}
      />
      <Action.OpenInBrowser
        title="Open in Console"
        url={`https://console.cloud.google.com/sql/instances/${instance.name}/overview?project=${projectId}`}
        shortcut={Keyboard.Shortcut.Common.OpenWith}
      />
    </ActionPanel.Section>
  );
}

function InstanceCopySection({ instance, projectId }: { instance: CloudSqlInstance; projectId: string }) {
  const primaryIp = getPrimaryIp(instance);

  return (
    <ActionPanel.Section title="Copy">
      <Action.CopyToClipboard
        title="Copy Instance Name"
        content={instance.name}
        shortcut={Keyboard.Shortcut.Common.CopyName}
      />
      {instance.connectionName && (
        <Action.CopyToClipboard
          title="Copy Connection Name"
          content={instance.connectionName}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
      )}
      {primaryIp && <Action.CopyToClipboard title="Copy Public IP" content={primaryIp} />}
      <Action.CopyToClipboard
        title="Copy Connect Command"
        content={`gcloud sql connect ${instance.name} --project=${projectId}`}
      />
    </ActionPanel.Section>
  );
}

/**
 * A toast is easy to miss, and a truncated list otherwise looks complete — so the
 * shortfall also gets a row that stays on screen, pointing at the console for the rest.
 */
function TruncatedNoticeItem({ resource, consoleUrl }: { resource: string; consoleUrl: string }) {
  return (
    <List.Item
      title={`Some ${resource} are not shown`}
      subtitle={`Stopped after ${SQLADMIN_MAX_PAGES} pages of results`}
      icon={{ source: Icon.Warning, tintColor: Color.Orange }}
      accessories={[{ tag: { value: "Partial", color: Color.Orange } }]}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in Console" url={consoleUrl} />
        </ActionPanel>
      }
    />
  );
}

interface CloudSqlViewProps {
  projectId: string;
  gcloudPath: string;
  onProjectChange?: (projectId: string) => void;
}

export default function CloudSqlView({ projectId, gcloudPath, onProjectChange }: CloudSqlViewProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [instances, setInstances] = useState<CloudSqlInstance[]>([]);
  const [isTruncated, setIsTruncated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { push } = useNavigation();
  const { isEnabled: isStreamerMode } = useStreamerMode();

  useEffect(() => {
    initializeQuickLink(projectId);
    fetchInstances();
  }, [projectId, gcloudPath]);

  async function fetchInstances() {
    setIsLoading(true);
    setError(null);

    try {
      const { items, truncated } = await listCloudSqlInstances(gcloudPath, projectId);
      setInstances(items);
      setIsTruncated(truncated);

      if (truncated) {
        showToast({
          style: Toast.Style.Failure,
          title: "Showing partial results",
          message: `Stopped after ${SQLADMIN_MAX_PAGES} pages — some instances are not listed`,
        });
      } else if (items.length === 0) {
        showToast({
          style: Toast.Style.Success,
          title: "No Cloud SQL instances found",
          message: "Create an instance to get started",
        });
      } else {
        showToast({
          style: Toast.Style.Success,
          title: "Instances loaded",
          message: `Found ${items.length} instances`,
        });
      }
    } catch (err) {
      console.error("Error fetching Cloud SQL instances:", err);
      const friendly = friendlyErrorMessage(err, "Failed to fetch instances");
      setError(friendly.message);
    } finally {
      setIsLoading(false);
    }
  }

  function viewInstanceDetails(instance: CloudSqlInstance) {
    recordRecentCloudSqlInstance(instance, projectId);
    const status = getInstanceStatus(instance);
    const settings = instance.settings;
    const backup = settings?.backupConfiguration;
    const maintenance = settings?.maintenanceWindow;
    const primaryIp = getPrimaryIp(instance);

    const ipRows =
      instance.ipAddresses && instance.ipAddresses.length > 0
        ? instance.ipAddresses
            .map((ip) => `- **${ip.type}:** \`${maskIPIfEnabled(ip.ipAddress, isStreamerMode)}\``)
            .join("\n")
        : "- No IP addresses assigned";

    const authorizedNetworks = settings?.ipConfiguration?.authorizedNetworks;
    const authorizedRows =
      authorizedNetworks && authorizedNetworks.length > 0
        ? authorizedNetworks
            .map((net) => `- ${net.name ? `**${net.name}:** ` : ""}\`${maskIPIfEnabled(net.value, isStreamerMode)}\``)
            .join("\n")
        : "- None";

    const markdown = `# ${instance.name}

## Overview
- **Status:** ${status.text}
- **Engine:** ${formatDatabaseVersion(instance.databaseVersion)}${
      instance.databaseInstalledVersion && instance.databaseInstalledVersion !== instance.databaseVersion
        ? ` (running ${formatDatabaseVersion(instance.databaseInstalledVersion)})`
        : ""
    }
- **Region:** ${instance.region || "—"}${instance.gceZone ? ` (${instance.gceZone})` : ""}
- **Availability:** ${settings?.availabilityType === "REGIONAL" ? "Regional (HA)" : "Zonal"}${
      instance.secondaryGceZone ? ` · secondary ${instance.secondaryGceZone}` : ""
    }
- **Tier:** ${settings?.tier || "—"}${settings?.edition ? ` · ${settings.edition}` : ""}
- **Storage:** ${settings?.dataDiskSizeGb ? `${settings.dataDiskSizeGb} GB` : "—"}${
      settings?.dataDiskType ? ` (${settings.dataDiskType})` : ""
    }
- **Created:** ${formatTimestamp(instance.createTime)}
- **Deletion protection:** ${settings?.deletionProtectionEnabled ? "Enabled" : "Disabled"}

## Connectivity
- **Connection name:** \`${instance.connectionName || "—"}\`
- **Public IP:** ${settings?.ipConfiguration?.ipv4Enabled ? "Enabled" : "Disabled"}
- **Private network:** ${settings?.ipConfiguration?.privateNetwork ? `\`${settings.ipConfiguration.privateNetwork}\`` : "None"}
- **SSL mode:** ${settings?.ipConfiguration?.sslMode || (settings?.ipConfiguration?.requireSsl ? "Required" : "—")}

### IP addresses
${ipRows}

### Authorized networks
${authorizedRows}

## Backups
- **Automated backups:** ${backup?.enabled ? "Enabled" : "Disabled"}
- **Backup window:** ${backup?.startTime ? `${backup.startTime} UTC` : "—"}
- **Backup location:** ${backup?.location || "—"}
- **Retained backups:** ${backup?.backupRetentionSettings?.retainedBackups ?? "—"}
- **Point-in-time recovery:** ${backup?.pointInTimeRecoveryEnabled ? "Enabled" : "Disabled"}${
      backup?.transactionLogRetentionDays ? ` · ${backup.transactionLogRetentionDays}d transaction logs` : ""
    }

## Maintenance
- **Window:** ${
      maintenance?.day !== undefined || maintenance?.hour !== undefined
        ? `${MAINTENANCE_DAYS[maintenance?.day ?? 0]} at ${String(maintenance?.hour ?? 0).padStart(2, "0")}:00 UTC`
        : "Any window"
    }
- **Update track:** ${maintenance?.updateTrack || "—"}

${
  instance.serviceAccountEmailAddress
    ? `## Service account
\`${maskEmailIfEnabled(instance.serviceAccountEmailAddress, isStreamerMode)}\``
    : ""
}
${
  primaryIp
    ? `
> Connect with: \`gcloud sql connect ${instance.name} --project=${projectId}\``
    : ""
}
`;

    push(
      <Detail
        markdown={markdown}
        navigationTitle={instance.name}
        actions={
          <ActionPanel>
            <InstanceNavigationSection instance={instance} projectId={projectId} gcloudPath={gcloudPath} />
            <InstanceCopySection instance={instance} projectId={projectId} />
            <ActionPanel.Section title="Cloud Shell">
              <CloudShellAction projectId={projectId} />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />,
    );
  }

  if (error) {
    return (
      <List>
        <ApiErrorView error={error} projectId={projectId} apiName="sqladmin" onRetry={fetchInstances} />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search Cloud SQL instances..."
      navigationTitle={`Cloud SQL - ${projectId}`}
      searchBarAccessory={
        <ServiceViewBar
          projectId={projectId}
          gcloudPath={gcloudPath}
          serviceName="cloudsql"
          onProjectChange={onProjectChange}
        />
      }
      actions={
        <ActionPanel>
          <Action title="Refresh" icon={Icon.RotateClockwise} onAction={fetchInstances} />
          <Action.OpenInBrowser
            title="Open Cloud SQL Console"
            url={`https://console.cloud.google.com/sql/instances?project=${projectId}`}
          />
          <ActionPanel.Section title="Cloud Shell">
            <CloudShellAction projectId={projectId} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      {instances.length === 0 && !isLoading ? (
        <List.EmptyView
          title="No Cloud SQL Instances"
          description="Create an instance to get started"
          icon={{ source: Icon.HardDrive }}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Open Cloud SQL Console"
                url={`https://console.cloud.google.com/sql/instances?project=${projectId}`}
              />
              <Action title="Refresh" icon={Icon.RotateClockwise} onAction={fetchInstances} />
              <ActionPanel.Section title="Cloud Shell">
                <CloudShellAction projectId={projectId} />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ) : (
        [
          ...instances.map((instance) => {
            const status = getInstanceStatus(instance);
            const isHighAvailability = instance.settings?.availabilityType === "REGIONAL";

            return (
              <List.Item
                key={instance.name}
                title={instance.name}
                subtitle={formatDatabaseVersion(instance.databaseVersion)}
                icon={{ source: Icon.HardDrive, tintColor: status.color }}
                accessories={[
                  ...(isHighAvailability ? [{ icon: Icon.Layers, tooltip: "Regional (HA)" }] : []),
                  ...(instance.settings?.tier ? [{ text: instance.settings.tier, tooltip: "Machine type" }] : []),
                  ...(instance.region ? [{ text: instance.region }] : []),
                  { tag: { value: status.text, color: status.color } },
                ]}
                actions={
                  <ActionPanel>
                    <InstanceNavigationSection
                      instance={instance}
                      projectId={projectId}
                      gcloudPath={gcloudPath}
                      onViewDetails={() => viewInstanceDetails(instance)}
                    />
                    <InstanceCopySection instance={instance} projectId={projectId} />
                    <ActionPanel.Section>
                      <Action title="Refresh" icon={Icon.RotateClockwise} onAction={fetchInstances} />
                    </ActionPanel.Section>
                    <ActionPanel.Section title="Cloud Shell">
                      <CloudShellAction projectId={projectId} />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          }),
          ...(isTruncated
            ? [
                <TruncatedNoticeItem
                  key="cloudsql-truncated"
                  resource="instances"
                  consoleUrl={`https://console.cloud.google.com/sql/instances?project=${projectId}`}
                />,
              ]
            : []),
        ]
      )}
    </List>
  );
}

interface SubViewProps {
  projectId: string;
  gcloudPath: string;
  instanceName: string;
}

/** Databases and users can only be listed while the instance is actually running. */
interface InstanceSubViewProps {
  projectId: string;
  gcloudPath: string;
  instance: CloudSqlInstance;
}

/** The API rejects databases/users listings on a stopped instance with a 400. */
function isInstanceNotRunningError(message: string): boolean {
  return message.toLowerCase().includes("instance is not running");
}

/**
 * A stopped instance is an ordinary state, not a failure, so it gets an explanation
 * and a way forward rather than the generic API error screen.
 */
function InstanceNotRunningView({
  instance,
  projectId,
  resource,
}: {
  instance: CloudSqlInstance;
  projectId: string;
  resource: string;
}) {
  const availability = getInstanceAvailability(instance);
  const status = getInstanceStatus(instance);

  // The third case is reached only via the error fallback, when the cached state still
  // says RUNNABLE but the API has already rejected the request.
  const { title, reason } =
    availability === "stopped"
      ? { title: "Instance Is Stopped", reason: "is stopped. Start the instance to see them." }
      : availability === "transitional"
        ? {
            title: `Instance Is ${status.text}`,
            reason: `is ${status.text.toLowerCase()}. Try again once it is running.`,
          }
        : { title: "Instance Is Not Running", reason: "is not running. Try again once it is running." };

  return (
    <List.EmptyView
      title={title}
      description={`Cloud SQL cannot list ${resource} while "${instance.name}" ${reason}`}
      icon={{
        source: availability === "stopped" ? Icon.Stop : Icon.Clock,
        tintColor: availability === "stopped" ? Color.SecondaryText : status.color,
      }}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Open in Console"
            url={`https://console.cloud.google.com/sql/instances/${instance.name}/overview?project=${projectId}`}
            shortcut={Keyboard.Shortcut.Common.OpenWith}
          />
          {/* Only a stopped instance can be brought back with an activation-policy change. */}
          {availability === "stopped" && (
            <Action.CopyToClipboard
              title="Copy Start Command"
              content={`gcloud sql instances patch ${instance.name} --project=${projectId} --activation-policy=ALWAYS`}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

function DatabasesView({ projectId, gcloudPath, instance }: InstanceSubViewProps) {
  const instanceName = instance.name;
  const [isLoading, setIsLoading] = useState(true);
  const [databases, setDatabases] = useState<CloudSqlDatabase[]>([]);
  const [error, setError] = useState<string | null>(null);
  const isRunning = getInstanceAvailability(instance) === "running";

  useEffect(() => {
    // Skip the request entirely when we already know it will be rejected.
    if (!isRunning) {
      setIsLoading(false);
      return;
    }
    fetchDatabases();
  }, []);

  async function fetchDatabases() {
    setIsLoading(true);
    setError(null);

    try {
      const databaseList = await listCloudSqlDatabases(gcloudPath, projectId, instanceName);
      setDatabases(databaseList);
    } catch (err) {
      console.error("Error fetching databases:", err);
      const friendly = friendlyErrorMessage(err, "Failed to fetch databases");
      setError(friendly.message);
    } finally {
      setIsLoading(false);
    }
  }

  if (!isRunning || (error && isInstanceNotRunningError(error))) {
    return (
      <List navigationTitle={`Databases - ${instanceName}`}>
        <InstanceNotRunningView instance={instance} projectId={projectId} resource="databases" />
      </List>
    );
  }

  if (error) {
    return (
      <List>
        <ApiErrorView error={error} projectId={projectId} apiName="sqladmin" onRetry={fetchDatabases} />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search databases..."
      navigationTitle={`Databases - ${instanceName}`}
    >
      {databases.length === 0 && !isLoading ? (
        <List.EmptyView
          title="No Databases"
          description="This instance has no databases"
          icon={{ source: Icon.List }}
        />
      ) : (
        databases.map((database) => (
          <List.Item
            key={database.name}
            title={database.name}
            icon={{ source: Icon.List, tintColor: Color.Magenta }}
            accessories={[
              ...(database.charset ? [{ text: database.charset }] : []),
              ...(database.collation ? [{ text: database.collation, tooltip: "Collation" }] : []),
            ]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Database Name" content={database.name} />
                <Action.OpenInBrowser
                  title="Open in Console"
                  url={`https://console.cloud.google.com/sql/instances/${instanceName}/databases?project=${projectId}`}
                  shortcut={Keyboard.Shortcut.Common.OpenWith}
                />
                <Action title="Refresh" icon={Icon.RotateClockwise} onAction={fetchDatabases} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}

function UsersView({ projectId, gcloudPath, instance }: InstanceSubViewProps) {
  const instanceName = instance.name;
  const [isLoading, setIsLoading] = useState(true);
  const [users, setUsers] = useState<CloudSqlUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const { isEnabled: isStreamerMode } = useStreamerMode();
  const isRunning = getInstanceAvailability(instance) === "running";

  useEffect(() => {
    // Skip the request entirely when we already know it will be rejected.
    if (!isRunning) {
      setIsLoading(false);
      return;
    }
    fetchUsers();
  }, []);

  async function fetchUsers() {
    setIsLoading(true);
    setError(null);

    try {
      const userList = await listCloudSqlUsers(gcloudPath, projectId, instanceName);
      setUsers(userList);
    } catch (err) {
      console.error("Error fetching users:", err);
      const friendly = friendlyErrorMessage(err, "Failed to fetch users");
      setError(friendly.message);
    } finally {
      setIsLoading(false);
    }
  }

  if (!isRunning || (error && isInstanceNotRunningError(error))) {
    return (
      <List navigationTitle={`Users - ${instanceName}`}>
        <InstanceNotRunningView instance={instance} projectId={projectId} resource="users" />
      </List>
    );
  }

  if (error) {
    return (
      <List>
        <ApiErrorView error={error} projectId={projectId} apiName="sqladmin" onRetry={fetchUsers} />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search users..." navigationTitle={`Users - ${instanceName}`}>
      {users.length === 0 && !isLoading ? (
        <List.EmptyView title="No Users" description="This instance has no users" icon={{ source: Icon.Person }} />
      ) : (
        users.map((user) => {
          const isIamUser = Boolean(user.iamStatus) || user.type?.startsWith("CLOUD_IAM");
          // An IAM user's name is an email; a built-in user's is an opaque account name,
          // which maskSecret hides without dressing it up as an address.
          const displayName = user.name.includes("@")
            ? maskEmailIfEnabled(user.name, isStreamerMode)
            : maskSecretIfEnabled(user.name, isStreamerMode);
          // host is routinely an IP or CIDR, so it leaks just as readily as the name.
          const displayHost = user.host ? maskIPIfEnabled(user.host, isStreamerMode) : undefined;

          return (
            <List.Item
              key={`${user.name}@${user.host || "%"}`}
              title={displayName}
              subtitle={displayHost ? `host: ${displayHost}` : undefined}
              icon={{ source: isIamUser ? Icon.Key : Icon.Person, tintColor: isIamUser ? Color.Yellow : Color.Blue }}
              accessories={isIamUser ? [{ tag: { value: "IAM", color: Color.Yellow } }] : []}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy User Name" content={user.name} />
                  <Action.OpenInBrowser
                    title="Open in Console"
                    url={`https://console.cloud.google.com/sql/instances/${instanceName}/users?project=${projectId}`}
                    shortcut={Keyboard.Shortcut.Common.OpenWith}
                  />
                  <Action title="Refresh" icon={Icon.RotateClockwise} onAction={fetchUsers} />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}

function getBackupStatus(backup: CloudSqlBackupRun): StatusInfo {
  switch (backup.status) {
    case "SUCCESSFUL":
      return { icon: Icon.CheckCircle, color: Color.Green, text: "Successful" };
    case "RUNNING":
      return { icon: Icon.Clock, color: Color.Yellow, text: "Running" };
    case "ENQUEUED":
      return { icon: Icon.Clock, color: Color.Yellow, text: "Enqueued" };
    case "PENDING":
      return { icon: Icon.Clock, color: Color.Yellow, text: "Pending" };
    case "FAILED":
      return { icon: Icon.XMarkCircle, color: Color.Red, text: "Failed" };
    case "DELETED":
      return { icon: Icon.Circle, color: Color.SecondaryText, text: "Deleted" };
    default:
      return { icon: Icon.Circle, color: Color.SecondaryText, text: backup.status || "Unknown" };
  }
}

function BackupsView({ projectId, gcloudPath, instanceName }: SubViewProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [backups, setBackups] = useState<CloudSqlBackupRun[]>([]);
  const [isTruncated, setIsTruncated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { push } = useNavigation();

  useEffect(() => {
    fetchBackups();
  }, []);

  async function fetchBackups() {
    setIsLoading(true);
    setError(null);

    try {
      const { items, truncated } = await listCloudSqlBackupRuns(gcloudPath, projectId, instanceName);
      setBackups(items);
      setIsTruncated(truncated);

      if (truncated) {
        showToast({
          style: Toast.Style.Failure,
          title: "Showing partial results",
          message: `Stopped after ${SQLADMIN_MAX_PAGES} pages — older backups are not listed`,
        });
      }
    } catch (err) {
      console.error("Error fetching backups:", err);
      const friendly = friendlyErrorMessage(err, "Failed to fetch backups");
      setError(friendly.message);
    } finally {
      setIsLoading(false);
    }
  }

  function handleCreateBackup() {
    push(
      <CreateBackupForm
        projectId={projectId}
        gcloudPath={gcloudPath}
        instanceName={instanceName}
        onCreated={fetchBackups}
      />,
    );
  }

  if (error) {
    return (
      <List>
        <ApiErrorView error={error} projectId={projectId} apiName="sqladmin" onRetry={fetchBackups} />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search backups..."
      navigationTitle={`Backups - ${instanceName}`}
      actions={
        <ActionPanel>
          <Action
            title="Create Backup"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            onAction={handleCreateBackup}
          />
          <Action title="Refresh" icon={Icon.RotateClockwise} onAction={fetchBackups} />
        </ActionPanel>
      }
    >
      {backups.length === 0 && !isLoading ? (
        <List.EmptyView
          title="No Backups"
          description="This instance has no backup runs yet"
          icon={{ source: Icon.Clock }}
          actions={
            <ActionPanel>
              <Action
                title="Create Backup"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                onAction={handleCreateBackup}
              />
              <Action title="Refresh" icon={Icon.RotateClockwise} onAction={fetchBackups} />
            </ActionPanel>
          }
        />
      ) : (
        [
          ...backups.map((backup) => {
            const status = getBackupStatus(backup);
            const isOnDemand = backup.type === "ON_DEMAND";

            return (
              <List.Item
                key={backup.id}
                title={formatTimestamp(backup.startTime)}
                subtitle={backup.description || undefined}
                icon={{ source: Icon.Clock, tintColor: status.color }}
                accessories={[
                  ...(backup.location ? [{ text: backup.location }] : []),
                  {
                    tag: {
                      value: isOnDemand ? "On-demand" : "Automated",
                      color: isOnDemand ? Color.Blue : Color.Purple,
                    },
                  },
                  { tag: { value: status.text, color: status.color } },
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Create Backup"
                      icon={Icon.Plus}
                      shortcut={Keyboard.Shortcut.Common.New}
                      onAction={handleCreateBackup}
                    />
                    <Action.CopyToClipboard title="Copy Backup ID" content={backup.id} />
                    <Action.OpenInBrowser
                      title="Open in Console"
                      url={`https://console.cloud.google.com/sql/instances/${instanceName}/backups?project=${projectId}`}
                      shortcut={Keyboard.Shortcut.Common.OpenWith}
                    />
                    <Action title="Refresh" icon={Icon.RotateClockwise} onAction={fetchBackups} />
                  </ActionPanel>
                }
              />
            );
          }),
          ...(isTruncated
            ? [
                <TruncatedNoticeItem
                  key="cloudsql-backups-truncated"
                  resource="backups"
                  consoleUrl={`https://console.cloud.google.com/sql/instances/${instanceName}/backups?project=${projectId}`}
                />,
              ]
            : []),
        ]
      )}
    </List>
  );
}

interface CreateBackupFormProps {
  projectId: string;
  gcloudPath: string;
  instanceName: string;
  onCreated: () => void;
}

function CreateBackupForm({ projectId, gcloudPath, instanceName, onCreated }: CreateBackupFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const { pop } = useNavigation();

  async function handleSubmit(values: { description: string }) {
    setIsLoading(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Starting backup...",
      message: instanceName,
    });

    try {
      // An empty description is valid; send none rather than an empty string.
      const description = values.description.trim();
      await createCloudSqlBackupRun(gcloudPath, projectId, instanceName, description || undefined);
      toast.style = Toast.Style.Success;
      toast.title = "Backup started";
      toast.message = "It may take a few minutes to complete";
      onCreated();
      pop();
    } catch (err) {
      console.error("Error creating backup:", err);
      const friendly = friendlyErrorMessage(err, "Failed to create backup");
      toast.style = Toast.Style.Failure;
      toast.title = friendly.title;
      toast.message = friendly.message;
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={`Create Backup - ${instanceName}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Backup" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Instance"
        text={`${instanceName}\n\nOn-demand backups are retained until you delete them and are billed as storage.`}
      />
      <Form.TextField
        id="description"
        title="Description"
        placeholder="e.g. before schema migration"
        defaultValue="On-demand backup from Raycast"
        info="Shown in the backup list — use it to tell on-demand backups apart later"
        autoFocus
      />
    </Form>
  );
}
