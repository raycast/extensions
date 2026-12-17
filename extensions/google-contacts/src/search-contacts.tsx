import { useState, useMemo, useCallback } from "react";
import { getPreferenceValues } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { google } from "./oauth";
import { filterContacts, groupByLetter, matchesGroup, SortField, sortContacts } from "./helpers";
import { useContacts, useContactGroups } from "./hooks";
import { ContactSection, ViewMode } from "./types";
import ContactList from "./components/ContactList";
import ContactGrid from "./components/ContactGrid";

function SearchContacts() {
  const { defaultView, sortBy } = getPreferenceValues<Preferences>();
  const [viewMode, setViewMode] = useState<ViewMode>(defaultView ?? "detail");
  const [sortField, setSortField] = useState<SortField>(sortBy ?? "first");
  const [selectedGroup, setSelectedGroup] = useState<string>("all");
  const [searchText, setSearchText] = useState("");

  const { data: contacts, isLoading: contactsLoading, revalidate } = useContacts();
  const { data: groups, isLoading: groupsLoading } = useContactGroups();

  const sortedContacts = useMemo(() => sortContacts(contacts ?? [], sortField), [contacts, sortField]);

  const sections = useMemo<ContactSection[]>(() => {
    const inGroup =
      selectedGroup === "all" ? sortedContacts : sortedContacts.filter((c) => matchesGroup(c, selectedGroup));
    if (searchText.trim()) {
      return [{ contacts: filterContacts(inGroup, searchText) }];
    }
    return groupByLetter(inGroup, sortField).map(([title, sectionContacts]) => ({ title, contacts: sectionContacts }));
  }, [sortedContacts, selectedGroup, searchText, sortField]);

  const handleViewModeChange = useCallback((value: string) => {
    setViewMode(value as ViewMode);
  }, []);

  const handleSortFieldChange = useCallback((value: string) => {
    setSortField(value as SortField);
  }, []);

  const handleFilterByGroup = useCallback((groupResourceName: string) => {
    setSelectedGroup(groupResourceName);
  }, []);

  const sharedProps = {
    sections,
    groups: groups ?? [],
    isLoading: contactsLoading || groupsLoading,
    searchText,
    onSearchTextChange: setSearchText,
    viewMode,
    sortField,
    selectedGroup,
    onViewModeChange: handleViewModeChange,
    onSortFieldChange: handleSortFieldChange,
    onContactDeleted: revalidate,
    onContactUpdated: revalidate,
    onRefresh: revalidate,
    onFilterByGroup: handleFilterByGroup,
  };

  if (viewMode === "grid") {
    return <ContactGrid {...sharedProps} />;
  }
  return <ContactList {...sharedProps} />;
}

export default withAccessToken(google())(SearchContacts);
