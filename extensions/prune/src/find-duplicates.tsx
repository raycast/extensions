import { List } from "@raycast/api";
import { ReviewTrashAction } from "./trash-preview";
import { FileResult, FolderCommand, ReportList, formatBytes, useReport, type FileEntry } from "./report";

type Group = { id: string; wastedBytes: number; copies: FileEntry[] };
type Report = { groupCount: number; groups: Group[] };

export default function Command() {
  return <DuplicateSearch />;
}

export function DuplicateSearch({ photos = false }: { photos?: boolean }) {
  const title = photos ? "Find Similar Photos" : "Find Duplicates";
  return (
    <FolderCommand
      title={title}
      description={
        photos
          ? "Group photos that look alike. Review each match before moving anything."
          : "Find byte-for-byte copies in one folder."
      }
      open={(folder) => <Results folder={folder} photos={photos} title={title} />}
    />
  );
}

function Results({ folder, photos, title }: { folder: string; photos: boolean; title: string }) {
  const { data, refresh, ...state } = useReport<Report>([
    "duplicates",
    ...(photos ? ["--photos"] : []),
    "--root",
    folder,
    "--top",
    "25",
    "--json",
  ]);
  return (
    <ReportList title={title} {...state} empty={photos ? "No Similar Photos Found" : "No Identical Files Found"}>
      {data?.groups.map((group, index) => (
        <List.Section
          key={group.id}
          title={`Group ${index + 1} of ${data.groupCount}`}
          subtitle={`${group.copies.length} matches · ${formatBytes(group.wastedBytes)} extra`}
        >
          {group.copies.map((copy) => (
            <FileResult
              key={copy.path}
              entry={copy}
              review={<ReviewTrashAction path={copy.path} onMoved={refresh} />}
            />
          ))}
        </List.Section>
      ))}
    </ReportList>
  );
}
