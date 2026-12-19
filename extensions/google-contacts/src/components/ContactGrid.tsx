import { Action, ActionPanel, Grid, Icon, Image } from "@raycast/api";
import { getAvatarIcon } from "@raycast/utils";
import { getDisplayName, getPhotoUrl, isStarred, SortField } from "../helpers";
import { ContactGroup, ContactSection, ViewMode, VIEW_MODE_OPTIONS } from "../types";
import ContactActions from "./ContactActions";
import ContactForm from "./ContactForm";

interface ContactGridProps {
  sections: ContactSection[];
  groups: ContactGroup[];
  isLoading: boolean;
  searchText: string;
  onSearchTextChange: (text: string) => void;
  viewMode: ViewMode;
  sortField: SortField;
  selectedGroup: string;
  onViewModeChange: (value: string) => void;
  onSortFieldChange: (value: string) => void;
  onContactDeleted: () => void;
  onContactUpdated: () => void;
  onRefresh: () => void;
  onFilterByGroup: (groupResourceName: string) => void;
}

function ViewModeDropdown({ value, onChange }: { value: ViewMode; onChange: (value: string) => void }) {
  return (
    <Grid.Dropdown tooltip="View" storeValue value={value} onChange={onChange}>
      {VIEW_MODE_OPTIONS.map((opt) => (
        <Grid.Dropdown.Item key={opt.value} title={opt.title} value={opt.value} icon={opt.icon} />
      ))}
    </Grid.Dropdown>
  );
}

export default function ContactGrid({
  sections,
  groups,
  isLoading,
  searchText,
  onSearchTextChange,
  viewMode,
  sortField,
  selectedGroup,
  onViewModeChange,
  onSortFieldChange,
  onContactDeleted,
  onContactUpdated,
  onRefresh,
  onFilterByGroup,
}: ContactGridProps) {
  return (
    <Grid
      isLoading={isLoading}
      columns={5}
      fit={Grid.Fit.Contain}
      navigationTitle="Search Contacts"
      filtering={false}
      searchText={searchText}
      onSearchTextChange={onSearchTextChange}
      searchBarPlaceholder="Search contacts"
      searchBarAccessory={<ViewModeDropdown value={viewMode} onChange={onViewModeChange} />}
    >
      <Grid.EmptyView
        title="No Contacts Found"
        description="Try a different search or create a new contact"
        icon={Icon.TwoPeople}
        actions={
          <ActionPanel>
            <Action.Push title="Create Contact" icon={Icon.Plus} target={<ContactForm onSaved={onRefresh} />} />
          </ActionPanel>
        }
      />
      {sections.map(({ title, contacts: sectionContacts }) => (
        <Grid.Section key={title ?? "results"} title={title}>
          {sectionContacts.map((contact) => {
            const displayName = getDisplayName(contact);
            const photoUrl = getPhotoUrl(contact);
            const starred = isStarred(contact);

            return (
              <Grid.Item
                key={contact.resourceName}
                content={photoUrl ? { source: photoUrl, mask: Image.Mask.Circle } : getAvatarIcon(displayName)}
                title={displayName}
                accessory={starred ? { icon: Icon.Star, tooltip: "Starred" } : undefined}
                actions={
                  <ContactActions
                    contact={contact}
                    groups={groups}
                    viewMode={viewMode}
                    sortField={sortField}
                    selectedGroup={selectedGroup}
                    onViewModeChange={onViewModeChange}
                    onSortFieldChange={onSortFieldChange}
                    onContactDeleted={onContactDeleted}
                    onContactUpdated={onContactUpdated}
                    onRefresh={onRefresh}
                    onFilterByGroup={onFilterByGroup}
                  />
                }
              />
            );
          })}
        </Grid.Section>
      ))}
    </Grid>
  );
}
