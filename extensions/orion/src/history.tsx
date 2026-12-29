import { List } from "@raycast/api";
import { useState } from "react";
import { groupHistoryByDay } from "./utils";
import useHistorySearch from "src/hooks/useHistorySearch";
import HistoryListSection from "src/components/HistoryListSection";
import ProfileError from "./components/ProfileError";
import useProfiles, { useSelectedProfileId } from "./hooks/useProfiles";
import ProfileDropdown from "./components/ProfileDropdown";

export default function Command() {
  const { profiles, profileError } = useProfiles();
  if (profileError) return <ProfileError message={profileError} />;
  if (!profiles) return <List isLoading />;
  return <ProfileContent profiles={profiles} />;
}

function ProfileContent({ profiles }: { profiles: import("./types").ProfileList }) {
  const [searchText, setSearchText] = useState<string>();
  const { selectedProfileId, setSelectedProfileId } = useSelectedProfileId("Defaults");
  const { data, isLoading, permissionView } = useHistorySearch(selectedProfileId, searchText);

  if (permissionView) {
    return permissionView;
  }

  const groupedHistoryEntries = data?.reduce(groupHistoryByDay, new Map());

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setSearchText}
      searchBarAccessory={
        <ProfileDropdown
          profiles={profiles}
          selectedProfileId={selectedProfileId}
          onProfileSelected={setSelectedProfileId}
        />
      }
    >
      {groupedHistoryEntries &&
        Array.from(groupedHistoryEntries.entries()).map(([date, entries]) => (
          <HistoryListSection key={date} title={date} entries={entries} searchText={searchText} />
        ))}
    </List>
  );
}
