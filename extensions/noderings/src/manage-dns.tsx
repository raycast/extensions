import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import {
  CONSOLE_BASE_URL,
  DnsGeoRecord,
  DnsRecord,
  DnsZone,
  DnsZoneState,
  createDnsZone,
  deleteDnsGeoRecord,
  deleteDnsRecord,
  deleteDnsZone,
  hasApiToken,
  listDnsGeoRecords,
  listDnsRecords,
  listDnsZones,
  upsertDnsRecord,
} from "./api/client";
import { MissingTokenView } from "./components/MissingTokenView";

const SUPPORTED_RECORD_TYPES = ["A", "AAAA", "CNAME", "ALIAS", "MX", "TXT", "SRV", "CAA", "NS"] as const;

function normalizeRecordName(name: string): string {
  const trimmed = name.trim().toLowerCase();
  return trimmed === "" ? "@" : trimmed;
}

function zoneStateTag(state?: DnsZoneState): { value: string; color: Color } {
  switch (state) {
    case "DNS_ZONE_STATE_ACTIVE":
      return { value: "Active", color: Color.Green };
    case "DNS_ZONE_STATE_PENDING_NS":
      return { value: "Pending NS", color: Color.Orange };
    case "DNS_ZONE_STATE_DISABLED":
      return { value: "Disabled", color: Color.SecondaryText };
    case "DNS_ZONE_STATE_DELETING":
      return { value: "Deleting", color: Color.Red };
    default:
      return { value: "Unknown", color: Color.SecondaryText };
  }
}

function delegationTag(delegationOk?: boolean): { value: string; color: Color } {
  if (delegationOk === true) {
    return { value: "Delegated", color: Color.Green };
  }
  if (delegationOk === false) {
    return { value: "Not Delegated", color: Color.Orange };
  }
  return { value: "Delegation Unknown", color: Color.SecondaryText };
}

function CreateZoneForm({ onCreated }: { onCreated: () => void }) {
  const { pop } = useNavigation();
  const [nameError, setNameError] = useState<string | undefined>();

  async function handleSubmit(values: { name: string }) {
    const clean = values.name.trim().toLowerCase();
    if (!clean || !clean.includes(".")) {
      setNameError("Enter a valid domain name (e.g. example.com)");
      return;
    }

    const toast = await showToast({ style: Toast.Style.Animated, title: `Creating zone ${clean}...` });
    try {
      await createDnsZone(clean);
      toast.style = Toast.Style.Success;
      toast.title = `Zone ${clean} created`;
      onCreated();
      pop();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to create zone";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <Form
      navigationTitle="Create DNS Zone"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Zone" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Zone Domain"
        placeholder="example.com"
        error={nameError}
        onChange={() => setNameError(undefined)}
      />
      <Form.Description text="After creating the zone, point your domain's nameservers to the assigned NodeRings GeoDNS nameservers." />
    </Form>
  );
}

function UpsertRecordForm({
  zone,
  initialRecord,
  existingRecords = [],
  onSaved,
}: {
  zone: DnsZone;
  initialRecord?: DnsRecord;
  existingRecords?: DnsRecord[];
  onSaved: () => void;
}) {
  const { pop } = useNavigation();
  const [nameError, setNameError] = useState<string | undefined>();
  const [rdataError, setRdataError] = useState<string | undefined>();
  const isEditing = Boolean(initialRecord);

  async function handleSubmit(values: { name?: string; type?: string; ttl: string; rdata: string }) {
    const name = isEditing ? initialRecord!.name : normalizeRecordName(values.name ?? "");
    const type = isEditing ? initialRecord!.type : (values.type ?? "A");
    const ttl = Number.parseInt(values.ttl.trim(), 10);
    const lines = values.rdata
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (!isEditing && !name) {
      setNameError("Record name is required");
      return;
    }
    if (lines.length === 0) {
      setRdataError("Enter at least one record value");
      return;
    }

    if (!isEditing) {
      const normalizedName = normalizeRecordName(name);
      const normalizedType = type.toUpperCase();
      const conflict = existingRecords.find(
        (record) => normalizeRecordName(record.name) === normalizedName && record.type.toUpperCase() === normalizedType,
      );
      if (conflict) {
        const confirmed = await confirmAlert({
          title: "Overwrite existing DNS record?",
          message: `A ${normalizedType} record for "${normalizedName}" already exists in ${zone.name}. Saving will replace its values.`,
          primaryAction: { title: "Overwrite", style: Alert.ActionStyle.Destructive },
        });
        if (!confirmed) {
          return;
        }
      }
    }

    const toast = await showToast({ style: Toast.Style.Animated, title: `Saving ${type} record...` });
    try {
      await upsertDnsRecord(zone.id, {
        name,
        type,
        ttl: Number.isFinite(ttl) && ttl > 0 ? ttl : 300,
        rdata: lines,
      });
      toast.style = Toast.Style.Success;
      toast.title = `Saved ${type} record for ${name}`;
      onSaved();
      pop();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to save DNS record";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <Form
      navigationTitle={initialRecord ? `Edit ${initialRecord.type} Record` : `Add Record — ${zone.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Record" icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {isEditing ? (
        <>
          <Form.Description title="Name" text={initialRecord!.name} />
          <Form.Description title="Type" text={initialRecord!.type} />
        </>
      ) : (
        <>
          <Form.TextField
            id="name"
            title="Name"
            placeholder="@ or www"
            defaultValue="@"
            error={nameError}
            onChange={() => setNameError(undefined)}
          />
          <Form.Dropdown id="type" title="Type" defaultValue="A">
            {SUPPORTED_RECORD_TYPES.map((recordType) => (
              <Form.Dropdown.Item key={recordType} value={recordType} title={recordType} />
            ))}
          </Form.Dropdown>
        </>
      )}
      <Form.TextField id="ttl" title="TTL (seconds)" defaultValue={String(initialRecord?.ttl ?? 300)} />
      <Form.TextArea
        id="rdata"
        title="Values (one per line)"
        placeholder="203.0.113.10"
        defaultValue={(initialRecord?.rdata ?? []).join("\n")}
        error={rdataError}
        onChange={() => setRdataError(undefined)}
      />
    </Form>
  );
}

function ZoneRecordsView({ zone }: { zone: DnsZone }) {
  const [typeFilter, setTypeFilter] = useState("ALL");

  const {
    data: recordsData,
    isLoading: isLoadingRecords,
    revalidate: revalidateRecords,
  } = useCachedPromise(async (zoneId: string) => listDnsRecords(zoneId), [zone.id]);

  const {
    data: geoData,
    isLoading: isLoadingGeo,
    revalidate: revalidateGeo,
  } = useCachedPromise(async (zoneId: string) => listDnsGeoRecords(zoneId), [zone.id]);

  const records = (recordsData?.records ?? []).filter(
    (record) => typeFilter === "ALL" || record.type.toUpperCase() === typeFilter,
  );
  const geoRecords = (geoData?.records ?? []).filter(
    (record) => typeFilter === "ALL" || record.type.toUpperCase() === typeFilter,
  );

  function refreshAll() {
    revalidateRecords();
    revalidateGeo();
  }

  async function handleDeleteRecord(record: DnsRecord) {
    if (record.system) {
      await showToast({ style: Toast.Style.Failure, title: "System records cannot be deleted" });
      return;
    }
    const confirmed = await confirmAlert({
      title: `Delete ${record.type} record?`,
      message: `Remove ${record.name} (${record.type}) from ${zone.name}?`,
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Deleting record..." });
    try {
      await deleteDnsRecord(zone.id, record.name, record.type);
      toast.style = Toast.Style.Success;
      toast.title = "Record deleted";
      revalidateRecords();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to delete record";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  async function handleDeleteGeoRecord(record: DnsGeoRecord) {
    const confirmed = await confirmAlert({
      title: `Delete GeoDNS ${record.type} record?`,
      message: `Remove GeoDNS routing for ${record.name} (${record.type}) in ${zone.name}?`,
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Deleting GeoDNS record..." });
    try {
      await deleteDnsGeoRecord(zone.id, record.name, record.type);
      toast.style = Toast.Style.Success;
      toast.title = "GeoDNS record deleted";
      revalidateGeo();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to delete GeoDNS record";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <List
      navigationTitle={`DNS Records — ${zone.name}`}
      isLoading={isLoadingRecords || isLoadingGeo}
      searchBarPlaceholder="Filter records by name or value..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Record Type" value={typeFilter} onChange={setTypeFilter}>
          <List.Dropdown.Item title="All Types" value="ALL" />
          {SUPPORTED_RECORD_TYPES.map((t) => (
            <List.Dropdown.Item key={t} title={t} value={t} />
          ))}
        </List.Dropdown>
      }
      actions={
        <ActionPanel>
          <Action.Push
            title="Add DNS Record"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            target={
              <UpsertRecordForm zone={zone} existingRecords={recordsData?.records ?? []} onSaved={revalidateRecords} />
            }
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refreshAll} />
        </ActionPanel>
      }
    >
      <List.Section title="DNS Records" subtitle={`${records.length} record${records.length === 1 ? "" : "s"}`}>
        {records.map((record) => {
          const joinedValues = (record.rdata ?? []).join(", ");
          return (
            <List.Item
              key={`${record.type}:${record.name}`}
              icon={Icon.Network}
              title={record.name}
              subtitle={joinedValues}
              accessories={[
                ...(record.system ? [{ tag: { value: "System", color: Color.SecondaryText } }] : []),
                { tag: { value: record.type, color: Color.Blue } },
                { text: `TTL ${record.ttl}s` },
              ]}
              actions={
                <ActionPanel>
                  {!record.system && (
                    <Action.Push
                      title="Edit Record"
                      icon={Icon.Pencil}
                      target={<UpsertRecordForm zone={zone} initialRecord={record} onSaved={revalidateRecords} />}
                    />
                  )}
                  <Action.Push
                    title="Add DNS Record"
                    icon={Icon.Plus}
                    shortcut={Keyboard.Shortcut.Common.New}
                    target={
                      <UpsertRecordForm
                        zone={zone}
                        existingRecords={recordsData?.records ?? []}
                        onSaved={revalidateRecords}
                      />
                    }
                  />
                  <Action.CopyToClipboard title="Copy Record Value" content={joinedValues} />
                  {!record.system && (
                    <Action
                      title="Delete Record"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={() => handleDeleteRecord(record)}
                    />
                  )}
                  <Action.OpenInBrowser
                    title="Open Zone in NodeRings Console"
                    url={`${CONSOLE_BASE_URL}/organization/dns/${encodeURIComponent(zone.id)}`}
                  />
                  <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refreshAll} />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>

      {geoRecords.length > 0 && (
        <List.Section
          title="GeoDNS Records"
          subtitle={`${geoRecords.length} geo record${geoRecords.length === 1 ? "" : "s"}`}
        >
          {geoRecords.map((geo) => {
            const overrideCount =
              Object.keys(geo.continents ?? {}).length +
              Object.keys(geo.countries ?? {}).length +
              Object.keys(geo.regions ?? {}).length;
            return (
              <List.Item
                key={`geo:${geo.type}:${geo.name}`}
                icon={Icon.Globe}
                title={geo.name}
                subtitle={`Default: ${geo.defaultRdata ?? "—"}`}
                accessories={[
                  { tag: { value: `Geo ${geo.type}`, color: Color.Purple } },
                  { text: `${overrideCount} geo rule${overrideCount === 1 ? "" : "s"}` },
                ]}
                actions={
                  <ActionPanel>
                    <Action.OpenInBrowser
                      title="Edit GeoDNS in NodeRings Console"
                      url={`${CONSOLE_BASE_URL}/organization/dns/${encodeURIComponent(zone.id)}`}
                    />
                    {geo.defaultRdata && (
                      <Action.CopyToClipboard title="Copy Default Target" content={geo.defaultRdata} />
                    )}
                    <Action
                      title="Delete GeoDNS Record"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={() => handleDeleteGeoRecord(geo)}
                    />
                    <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refreshAll} />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}

export default function ManageDnsCommand() {
  const tokenConfigured = hasApiToken();

  const { data, isLoading, revalidate } = useCachedPromise(async () => listDnsZones(), [], {
    execute: tokenConfigured,
  });

  if (!tokenConfigured) {
    return (
      <List>
        <MissingTokenView featureName="manage Free GeoDNS zones and records" />
      </List>
    );
  }

  const zones = data?.zones ?? [];

  async function handleDeleteZone(zone: DnsZone) {
    const confirmed = await confirmAlert({
      title: `Delete DNS zone ${zone.name}?`,
      message: "This removes the hosted zone and all its DNS records from NodeRings.",
      primaryAction: { title: "Delete Zone", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: `Deleting ${zone.name}...` });
    try {
      await deleteDnsZone(zone.id);
      toast.style = Toast.Style.Success;
      toast.title = `Zone ${zone.name} deleted`;
      revalidate();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to delete zone";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search DNS zones..."
      actions={
        <ActionPanel>
          <Action.Push
            title="Create DNS Zone"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            target={<CreateZoneForm onCreated={revalidate} />}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {zones.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Globe}
          title="No DNS Zones Found"
          description="Create your first Free GeoDNS zone on NodeRings."
          actions={
            <ActionPanel>
              <Action.Push
                title="Create DNS Zone"
                icon={Icon.Plus}
                target={<CreateZoneForm onCreated={revalidate} />}
              />
              <Action.OpenInBrowser title="Open Free GeoDNS Console" url={`${CONSOLE_BASE_URL}/organization/dns`} />
            </ActionPanel>
          }
        />
      ) : (
        zones.map((zone) => {
          const stateBadge = zoneStateTag(zone.state);
          const delegationBadge = delegationTag(zone.delegationOk);
          const nameservers = zone.assignedNameservers ?? [];
          return (
            <List.Item
              key={zone.id}
              icon={Icon.Globe}
              title={zone.name}
              subtitle={nameservers.length > 0 ? nameservers.join(", ") : undefined}
              accessories={[
                { tag: delegationBadge },
                ...(zone.geoEnabled ? [{ tag: { value: "GeoDNS", color: Color.Purple } }] : []),
                ...(zone.dnssecMode === "DNSSEC_MODE_SIGNED_ACTIVE"
                  ? [{ tag: { value: "DNSSEC", color: Color.Blue } }]
                  : []),
                { tag: stateBadge },
              ]}
              actions={
                <ActionPanel>
                  <Action.Push title="View DNS Records" icon={Icon.List} target={<ZoneRecordsView zone={zone} />} />
                  <Action.Push
                    title="Create DNS Zone"
                    icon={Icon.Plus}
                    shortcut={Keyboard.Shortcut.Common.New}
                    target={<CreateZoneForm onCreated={revalidate} />}
                  />
                  {nameservers.length > 0 && (
                    <Action.CopyToClipboard title="Copy Nameservers" content={nameservers.join("\n")} />
                  )}
                  <Action.OpenInBrowser
                    title="Open Zone in NodeRings Console"
                    url={`${CONSOLE_BASE_URL}/organization/dns/${encodeURIComponent(zone.id)}`}
                  />
                  <Action
                    title="Delete Zone"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => handleDeleteZone(zone)}
                  />
                  <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
