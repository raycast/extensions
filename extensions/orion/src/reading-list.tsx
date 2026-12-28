import { List } from "@raycast/api";
import BookmarkListItem from "./components/BookmarkListItem";
import ProfileError from "./components/ProfileError";
import useProfiles, { useSelectedProfileId } from "./hooks/useProfiles";
import ProfileDropdown from "./components/ProfileDropdown";
import useReadingList from "./hooks/useReadingList";

export default function Command() {
  const { profiles, profileError } = useProfiles();
  if (profileError) return <ProfileError message={profileError} />;
  if (!profiles) return <List isLoading />;
  return <ProfileContent profiles={profiles} />;
}

function ProfileContent({ profiles }: { profiles: import("./types").ProfileList }) {
  const { selectedProfileId, setSelectedProfileId } = useSelectedProfileId("Defaults");
  const { readingList } = useReadingList(selectedProfileId);

  return (
    <List
      isLoading={!readingList}
      searchBarPlaceholder="Search by title, domain name"
      searchBarAccessory={
        <ProfileDropdown
          profiles={profiles}
          selectedProfileId={selectedProfileId}
          onProfileSelected={setSelectedProfileId}
        />
      }
    >
      {readingList?.map((bookmark) => (
        <BookmarkListItem key={bookmark.uuid} bookmark={bookmark} />
      ))}
    </List>
  );
}
