import { Icon, Image, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { listOrgs, getAllOrgMetadata } from "./lib/sfdx";

const DEFAULT_ORG_COLOR = "#0284C7";

export interface OrgOption {
  value: string;
  title: string;
  icon: Image.ImageLike;
}

export function useDefaultOrgSelection(initialOrg = "") {
  const [selectedOrg, setSelectedOrg] = useState(initialOrg);
  const previousDefaultOrg = useRef<string | undefined>(undefined);

  const {
    data: orgs,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(listOrgs, [], {
    keepPreviousData: true,
  });

  useEffect(() => {
    if (!orgs || initialOrg) return;

    const defaultOrg = orgs.find((org) => org.isDefaultUsername);
    const defaultOrgValue = defaultOrg ? defaultOrg.alias || defaultOrg.username : undefined;

    if (
      defaultOrgValue &&
      (!previousDefaultOrg.current || selectedOrg === "" || selectedOrg === previousDefaultOrg.current)
    ) {
      setSelectedOrg(defaultOrgValue);
    }

    previousDefaultOrg.current = defaultOrgValue;
  }, [orgs, selectedOrg, initialOrg]);

  return { selectedOrg, setSelectedOrg, orgs, isLoading, error, revalidate };
}

// Shared option list for org dropdowns: value is alias/username (what sfdx
// functions expect), title prefers the user's custom label, icon is a cloud
// tinted with the org's color so the collapsed dropdown shows which org is
// selected at a glance.
export function useOrgOptions(): OrgOption[] {
  const { data: orgs } = useCachedPromise(listOrgs, [], { keepPreviousData: true });
  const { data: metadata } = useCachedPromise(getAllOrgMetadata, [], { keepPreviousData: true });

  return (orgs ?? []).map((org) => ({
    value: org.alias || org.username,
    title: metadata?.[org.username]?.label || org.alias || org.username,
    icon: { source: Icon.Cloud, tintColor: metadata?.[org.username]?.color || DEFAULT_ORG_COLOR },
  }));
}

export function OrgListDropdown({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const options = useOrgOptions();
  // A controlled dropdown whose value matches no item gets switched by Raycast to its first item, which
  // would drop an org chosen up front (for example one passed in from a widget) before the org list has
  // loaded. Keep an item for the chosen value until the real one appears.
  const keepSelected = value !== "" && !options.some((option) => option.value === value);

  return (
    <List.Dropdown tooltip="Select Org" value={value} onChange={onChange}>
      <List.Dropdown.Item key="none" value="" title="Select an org..." icon={Icon.Cloud} />
      {keepSelected ? (
        <List.Dropdown.Item key={`selected-${value}`} value={value} title={value} icon={Icon.Cloud} />
      ) : null}
      {options.map((option) => (
        <List.Dropdown.Item key={option.value} value={option.value} title={option.title} icon={option.icon} />
      ))}
    </List.Dropdown>
  );
}
