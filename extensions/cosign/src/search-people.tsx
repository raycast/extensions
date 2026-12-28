import type { LaunchProps } from "@raycast/api";
import { PersonActions, personContent } from "./components/entities";
import SearchList from "./components/SearchList";
import { fetchPerson } from "./lib/api";
import { absolute } from "./lib/inbox";
import type { PersonDetail, PersonResult } from "./lib/types";

export default function Command(props: LaunchProps<{ arguments: Arguments.SearchPeople }>) {
  return (
    <SearchList<PersonResult, PersonDetail>
      favoriteKind="people"
      recentsKey="people"
      tool="lookup_person"
      noun={["person", "people"]}
      initialQuery={props.arguments.query}
      placeholder="Search people by name or handle"
      emptyDescription="Type a name or handle, then press Enter."
      results={(raw: { items: PersonResult[] }) => raw.items}
      toItem={(p) => ({
        // A result without an id is identified by its profile URL instead, which read_person_profile also accepts.
        id: p.personIdentityId ?? p.profileUrl ?? p.name,
        hasProfile: Boolean(p.personIdentityId ?? p.profileUrl),
        title: p.name,
        subtitle: p.handle ?? undefined,
        imageUrl: p.imageUrl ?? undefined,
        verified: p.onCosign,
        keywords: p.handle ? [p.handle] : undefined,
        url: absolute(p.profileUrl ?? ""),
      })}
      fetchDetail={(id) => fetchPerson(id.includes("/") ? { profileUrl: id } : { personIdentityId: id })}
      content={personContent}
      actions={(person) => <PersonActions person={person} />}
    />
  );
}
