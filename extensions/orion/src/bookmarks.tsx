import { List } from "@raycast/api";
import useBookmarks from "./hooks/useBookmarks";
import BookmarkListItem from "./components/BookmarkListItem";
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
  const { selectedProfileId, setSelectedProfileId } = useSelectedProfileId("Defaults");
  const { bookmarks, isLoading } = useBookmarks(selectedProfileId);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search by title, domain name, or folder"
      searchBarAccessory={
        <ProfileDropdown
          profiles={profiles}
          selectedProfileId={selectedProfileId}
          onProfileSelected={setSelectedProfileId}
        />
      }
    >
      {bookmarks.map((bookmark) => (
        <BookmarkListItem key={bookmark.uuid} bookmark={bookmark} />
      ))}
    </List>
  );
}
